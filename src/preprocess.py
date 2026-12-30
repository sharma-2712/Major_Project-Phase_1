"""Read-only signal ingestion and recording-level quality checks for Phase 2.

The source ZIP is never extracted or modified. HDF5 recordings are read from
their ZIP streams and are processed at their original sampling frequency.
"""

from __future__ import annotations

import re
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any

import h5py
import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE_PATH = ROOT / "dataset" / "raw" / "open_DC_motor.zip"
WORKBOOK_PATH = ROOT / "dataset" / "raw" / "open_DC_motor-processing data.xlsx"
PROCESSED_DIR = ROOT / "dataset" / "processed"
MANIFEST_PATH = PROCESSED_DIR / "recording_manifest.csv"
QUALITY_PATH = PROCESSED_DIR / "recording_quality_summary.csv"
CHANNELS = ("Vibration", "Current", "Voltage")
STAGE_BY_FOLDER = {
    "01-Start 3V": "I",
    "02-Change 5V": "II",
    "03-Re_start 3V": "III",
    "04-Change 5V": "IV",
}


def parse_timestamp(value: Any, recording_id: str) -> str:
    """Use the workbook timestamp, with filename time as a documented fallback."""
    if value is not None and not pd.isna(value):
        text = str(value).strip()
        for fmt in ("%d/%m/%Y %H:%M:%S,%f", "%d/%m/%Y %H:%M:%S.%f", "%d/%m/%Y %H:%M:%S"):
            try:
                return datetime.strptime(text, fmt).isoformat(timespec="milliseconds")
            except ValueError:
                pass
        try:
            return pd.to_datetime(text, dayfirst=True).isoformat()
        except (ValueError, TypeError):
            pass

    match = re.search(r"(\d{4}_\d{2}_\d{2}_\d{2}_\d{2}_\d{2})", recording_id)
    if match:
        return datetime.strptime(match.group(1), "%Y_%m_%d_%H_%M_%S").isoformat()
    return ""


def stage_for_member(member: str) -> str:
    folder = member.split("/", 1)[0]
    return STAGE_BY_FOLDER.get(folder, "UNKNOWN")


def workbook_records() -> dict[str, dict[str, Any]]:
    workbook = pd.read_excel(WORKBOOK_PATH, sheet_name="Hoja1")
    records: dict[str, dict[str, Any]] = {}
    for _, row in workbook.iterrows():
        recording_id = Path(str(row["File"])).stem
        records[recording_id] = {"timestamp": parse_timestamp(row.get("Date"), recording_id)}
    return records


def channel_quality(signal: np.ndarray) -> dict[str, Any]:
    finite = np.isfinite(signal)
    if not finite.any():
        return {"missing_count": int(signal.size), "nan_count": int(np.isnan(signal).sum()),
                "infinite_count": int(np.isinf(signal).sum()), "constant": False,
                "minimum": np.nan, "maximum": np.nan}
    clean = signal[finite]
    return {
        "missing_count": int(signal.size - finite.sum()),
        "nan_count": int(np.isnan(signal).sum()),
        "infinite_count": int(np.isinf(signal).sum()),
        "constant": bool(np.ptp(clean) == 0),
        "minimum": float(clean.min()),
        "maximum": float(clean.max()),
    }


def inspect_recording(
    archive: zipfile.ZipFile,
    member: str,
    workbook_index: dict[str, dict[str, Any]],
) -> tuple[dict[str, Any], dict[str, Any], np.ndarray | None]:
    """Read one signal array and return manifest, quality, and samples."""
    recording_id = Path(member).stem
    stage_id = stage_for_member(member)
    metadata = workbook_index.get(recording_id, {})
    label_status = "unknown_health_label; Stage I provisional reference candidate" if stage_id == "I" else "unknown_health_label"
    manifest = {
        "recording_id": recording_id,
        "file_path": f"dataset/raw/open_DC_motor.zip::{member}",
        "stage_id": stage_id,
        "timestamp": metadata.get("timestamp", ""),
        "sample_count": "",
        "sampling_frequency": "",
        "label_status": label_status,
    }
    quality: dict[str, Any] = {
        "recording_id": recording_id,
        "stage_id": stage_id,
        "recording_status": "ok",
        "sample_count": "",
        "channel_count": "",
        "sampling_frequency": "",
        "nonfinite_total": "",
        "issues": "",
    }

    try:
        with archive.open(member) as stream, h5py.File(stream, "r") as hdf:
            if "open_DC_motor" not in hdf:
                raise ValueError("missing /open_DC_motor dataset")
            dataset = hdf["open_DC_motor"]
            if dataset.ndim != 2 or dataset.shape[1] != len(CHANNELS):
                raise ValueError(f"unexpected signal shape {dataset.shape}; expected samples × 3")
            samples = dataset[...]
            frequency = float(dataset.attrs["Frequency per channel"])
            channel_values = tuple(str(v) for v in dataset.attrs["Channels"])
            issues = []
            if channel_values != CHANNELS:
                issues.append(f"unexpected channel metadata {channel_values}")
            if not np.isfinite(frequency) or frequency <= 0:
                issues.append(f"invalid sampling frequency {frequency}")
            nonfinite = int((~np.isfinite(samples)).sum())
            if nonfinite:
                issues.append(f"{nonfinite} NaN/infinite samples")

            manifest.update(sample_count=int(samples.shape[0]), sampling_frequency=frequency)
            quality.update(sample_count=int(samples.shape[0]), channel_count=int(samples.shape[1]),
                           sampling_frequency=frequency, nonfinite_total=nonfinite,
                           recording_status="issue" if issues else "ok", issues="; ".join(issues))
            for channel_index, channel_name in enumerate(CHANNELS):
                detail = channel_quality(samples[:, channel_index])
                quality[f"{channel_name.lower()}_missing"] = detail["missing_count"]
                quality[f"{channel_name.lower()}_nan"] = detail["nan_count"]
                quality[f"{channel_name.lower()}_infinite"] = detail["infinite_count"]
                quality[f"{channel_name.lower()}_constant"] = detail["constant"]
                quality[f"{channel_name.lower()}_minimum"] = detail["minimum"]
                quality[f"{channel_name.lower()}_maximum"] = detail["maximum"]
            constant_channels = [
                channel for channel in CHANNELS
                if quality[f"{channel.lower()}_constant"]
            ]
            if constant_channels:
                quality["issues"] = "; ".join(filter(None, [quality["issues"], "constant channel(s): " + ", ".join(constant_channels)]))
                quality["recording_status"] = "issue"
            return manifest, quality, samples
    except Exception as exc:
        quality.update(recording_status="invalid_or_corrupt", issues=f"{type(exc).__name__}: {exc}")
        return manifest, quality, None


def list_hdf5_members(archive: zipfile.ZipFile) -> list[str]:
    return sorted(
        info.filename for info in archive.infolist()
        if not info.is_dir() and info.filename.lower().endswith(".hdf5")
    )


def write_recording_tables(manifest_rows: list[dict[str, Any]], quality_rows: list[dict[str, Any]]) -> None:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(manifest_rows).to_csv(MANIFEST_PATH, index=False, encoding="utf-8")
    pd.DataFrame(quality_rows).to_csv(QUALITY_PATH, index=False, encoding="utf-8")

