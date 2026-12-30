"""Window signals consistently and extract non-label statistical features."""

from __future__ import annotations

import zipfile
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import kurtosis, skew

from preprocess import (
    ARCHIVE_PATH,
    CHANNELS,
    MANIFEST_PATH,
    PROCESSED_DIR,
    inspect_recording,
    list_hdf5_members,
    workbook_records,
    write_recording_tables,
)


FEATURE_PATH = PROCESSED_DIR / "feature_dataset.csv"
WINDOW_SECONDS = 1.0
OVERLAP_FRACTION = 0.5


def feature_names() -> list[str]:
    names = []
    for channel in CHANNELS:
        prefix = channel.lower()
        names.extend(f"{prefix}_{name}" for name in (
            "mean", "standard_deviation", "rms", "minimum", "maximum",
            "peak_to_peak", "skewness", "kurtosis",
        ))
        if channel in ("Vibration", "Current"):
            names.extend(f"{prefix}_{name}" for name in (
                "crest_factor", "dominant_frequency_hz", "spectral_energy", "spectral_centroid_hz",
            ))
    return names


def statistical_features(signal: np.ndarray) -> dict[str, float]:
    signal = np.asarray(signal, dtype=np.float64)
    prefix_stats = {
        "mean": float(np.mean(signal)),
        "standard_deviation": float(np.std(signal, ddof=0)),
        "rms": float(np.sqrt(np.mean(np.square(signal)))),
        "minimum": float(np.min(signal)),
        "maximum": float(np.max(signal)),
        "peak_to_peak": float(np.ptp(signal)),
    }
    if prefix_stats["standard_deviation"] == 0:
        prefix_stats["skewness"] = 0.0
        prefix_stats["kurtosis"] = 0.0
    else:
        prefix_stats["skewness"] = float(skew(signal, bias=False))
        # Fisher excess kurtosis: a normal distribution is 0.
        prefix_stats["kurtosis"] = float(kurtosis(signal, fisher=True, bias=False))
    return prefix_stats


def spectral_features(signal: np.ndarray, sampling_frequency: float) -> dict[str, float]:
    """Compute one-sided spectrum measures after removing only the DC mean."""
    demeaned = np.asarray(signal, dtype=np.float64) - float(np.mean(signal))
    n = demeaned.size
    spectrum = np.fft.rfft(demeaned)
    power = np.square(np.abs(spectrum)) / (n * n)
    if n % 2 == 0:
        if power.size > 2:
            power[1:-1] *= 2
    elif power.size > 1:
        power[1:] *= 2
    frequency = np.fft.rfftfreq(n, d=1.0 / sampling_frequency)
    energy = float(np.sum(power))
    if energy <= 0 or power.size <= 1:
        dominant = 0.0
        centroid = 0.0
    else:
        # Exclude the DC bin so a sensor offset cannot become the motor frequency.
        dominant_index = 1 + int(np.argmax(power[1:]))
        dominant = float(frequency[dominant_index])
        centroid = float(np.sum(frequency[1:] * power[1:]) / np.sum(power[1:])) if np.sum(power[1:]) else 0.0
    rms = float(np.sqrt(np.mean(np.square(signal))))
    crest = float(np.max(np.abs(signal)) / rms) if rms > 0 else 0.0
    return {
        "crest_factor": crest,
        "dominant_frequency_hz": dominant,
        "spectral_energy": energy,
        "spectral_centroid_hz": centroid,
    }


def extract_window(window: np.ndarray, sampling_frequency: float) -> dict[str, float]:
    values: dict[str, float] = {}
    for index, channel in enumerate(CHANNELS):
        prefix = channel.lower()
        values.update({f"{prefix}_{key}": val for key, val in statistical_features(window[:, index]).items()})
        if channel in ("Vibration", "Current"):
            values.update({f"{prefix}_{key}": val for key, val in spectral_features(window[:, index], sampling_frequency).items()})
    return values


def complete_window_starts(sample_count: int, window_size: int, step_size: int) -> list[int]:
    if sample_count < window_size:
        return []
    return list(range(0, sample_count - window_size + 1, step_size))


def main() -> None:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    workbook_index = workbook_records()
    manifest_rows: list[dict[str, Any]] = []
    quality_rows: list[dict[str, Any]] = []
    feature_rows: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    with zipfile.ZipFile(ARCHIVE_PATH, "r") as archive:
        members = list_hdf5_members(archive)
        for index, member in enumerate(members, start=1):
            manifest, quality, samples = inspect_recording(archive, member, workbook_index)
            if manifest["recording_id"] in seen_ids:
                quality["recording_status"] = "invalid_or_corrupt"
                quality["issues"] = "; ".join(filter(None, [quality.get("issues", ""), "duplicate recording_id in archive"]))
                samples = None
            seen_ids.add(manifest["recording_id"])
            if manifest["recording_id"] not in workbook_index:
                quality["recording_status"] = "issue"
                quality["issues"] = "; ".join(filter(None, [quality.get("issues", ""), "no matching workbook row"]))

            if samples is not None:
                frequency = float(manifest["sampling_frequency"])
                window_size = int(round(WINDOW_SECONDS * frequency))
                step_size = int(round(window_size * (1.0 - OVERLAP_FRACTION)))
                starts = complete_window_starts(samples.shape[0], window_size, step_size)
                quality["window_count"] = len(starts)
                quality["tail_samples_not_windowed"] = int(samples.shape[0] - (starts[-1] + window_size)) if starts else int(samples.shape[0])
                for window_index, start in enumerate(starts):
                    stop = start + window_size
                    window = samples[start:stop, :]
                    if not np.isfinite(window).all():
                        quality["recording_status"] = "issue"
                        quality["issues"] = "; ".join(filter(None, [quality.get("issues", ""), f"window {window_index} has nonfinite values; window retained with NaN features"]))
                        features = {name: np.nan for name in feature_names()}
                    else:
                        features = extract_window(window, frequency)
                    row: dict[str, Any] = {
                        "recording_id": manifest["recording_id"],
                        "file_path": manifest["file_path"],
                        "stage_id": manifest["stage_id"],
                        "timestamp": manifest["timestamp"],
                        "label_status": manifest["label_status"],
                        "window_index": window_index,
                        "window_start_sample": start,
                        "window_end_sample_exclusive": stop,
                        "window_start_seconds": start / frequency,
                    }
                    row.update(features)
                    feature_rows.append(row)
            else:
                quality["window_count"] = 0
                quality["tail_samples_not_windowed"] = ""

            manifest_rows.append(manifest)
            quality_rows.append(quality)
            if index % 50 == 0 or index == len(members):
                print(f"Inspected {index}/{len(members)} recordings")

    write_recording_tables(manifest_rows, quality_rows)
    feature_frame = pd.DataFrame(feature_rows)
    # Keep metadata first and numeric feature columns afterwards.
    metadata_columns = ["recording_id", "file_path", "stage_id", "timestamp", "label_status",
                        "window_index", "window_start_sample", "window_end_sample_exclusive", "window_start_seconds"]
    feature_frame = feature_frame[metadata_columns + feature_names()]
    feature_frame.to_csv(FEATURE_PATH, index=False, encoding="utf-8")
    print(f"Manifest: {len(manifest_rows)} recordings -> {MANIFEST_PATH}")
    print(f"Feature table: {len(feature_frame)} windows, {len(feature_names())} numeric features -> {FEATURE_PATH}")
    status_counts = pd.Series([row["recording_status"] for row in quality_rows]).value_counts().to_dict()
    print(f"Recording quality status: {status_counts}")


if __name__ == "__main__":
    main()

