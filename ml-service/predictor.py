import csv
import hashlib
import json
import os
import re
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = Path(os.getenv("MODEL_PATH", PROJECT_ROOT / "models" / "isolation_forest.joblib")).resolve()
FEATURES_PATH = Path(os.getenv("FEATURE_COLUMNS_PATH", PROJECT_ROOT / "models" / "feature_columns.json")).resolve()
CALIBRATION_PATH = Path(os.getenv("CALIBRATION_PATH", PROJECT_ROOT / "models" / "anomaly_calibration.json")).resolve()
MANIFEST_PATH = PROJECT_ROOT / "dataset" / "processed" / "recording_manifest.csv"
PHASE4_THRESHOLDS_PATH = PROJECT_ROOT / "results" / "phase4" / "warning_thresholds.csv"
TREE_STABILITY_PATH = PROJECT_ROOT / "results" / "phase3" / "estimator_stability.csv"


@dataclass(frozen=True)
class ModelArtifacts:
    model: object
    feature_columns: list[str]
    calibration: dict
    recording_thresholds: dict[str, float]
    model_version: str
    spearman_score_rank: float | None

    @property
    def model_type(self) -> str:
        return type(self.model).__name__

    @property
    def n_features(self) -> int:
        return len(self.feature_columns)

    @property
    def n_estimators(self) -> int | None:
        value = getattr(self.model, "n_estimators", None)
        return int(value) if value is not None else None


def _read_feature_columns(path: Path) -> list[str]:
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if isinstance(data, list):
        return [str(item) for item in data]
    for key in ("feature_columns", "features", "selected_features"):
        if isinstance(data.get(key), list):
            return [str(item) for item in data[key]]
    raise ValueError(f"Could not find feature list in {path}")


def _recording_thresholds(calibration: dict) -> dict[str, float]:
    values = dict(calibration.get("recording_median_thresholds", {}))
    if not PHASE4_THRESHOLDS_PATH.is_file():
        raise FileNotFoundError(f"Phase 4 recording thresholds missing: {PHASE4_THRESHOLDS_PATH}")
    with PHASE4_THRESHOLDS_PATH.open(newline="", encoding="utf-8-sig") as stream:
        for row in csv.DictReader(stream):
            if row.get("score_aggregation") == "median_window_score_per_recording":
                values[row["quantile"]] = float(row["threshold"])
    required = {"q95", "q975", "q99"}
    if not required.issubset(values):
        raise ValueError("Recording-level q95/q97.5/q99 thresholds are incomplete")
    return {key: float(values[key]) for key in ("q95", "q975", "q99")}


def load_model_artifacts() -> ModelArtifacts:
    for path in (MODEL_PATH, FEATURES_PATH, CALIBRATION_PATH):
        if not path.is_file():
            raise FileNotFoundError(f"Required model artifact missing: {path}")
    model = joblib.load(MODEL_PATH)
    columns = _read_feature_columns(FEATURES_PATH)
    calibration = json.loads(CALIBRATION_PATH.read_text(encoding="utf-8-sig"))
    if len(columns) != int(getattr(model, "n_features_in_", -1)):
        raise ValueError("Feature-list length does not match saved model input width")
    digest = hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest()
    spearman = None
    if TREE_STABILITY_PATH.is_file():
        with TREE_STABILITY_PATH.open(newline="", encoding="utf-8-sig") as stream:
            for row in csv.DictReader(stream):
                if int(row["n_estimators"]) == int(getattr(model, "n_estimators", -1)):
                    spearman = float(row["spearman_score_rank_vs_2000_trees"])
                    break
    return ModelArtifacts(model, columns, calibration, _recording_thresholds(calibration), digest[:16], spearman)


def validate_feature_mapping(features: dict[str, float], artifacts: ModelArtifacts) -> list[float]:
    supplied = list(features.keys())
    expected = artifacts.feature_columns
    if supplied != expected:
        missing = [name for name in expected if name not in features]
        extra = [name for name in supplied if name not in expected]
        if missing or extra:
            raise ValueError(f"Feature names do not match; missing={missing}, extra={extra}")
        raise ValueError("Feature names are valid but must be supplied in saved model feature order")
    values = [float(features[name]) for name in expected]
    if not np.isfinite(values).all():
        raise ValueError("All model feature values must be finite numbers")
    return values


def score_feature_windows(feature_rows: list[dict[str, float]], artifacts: ModelArtifacts) -> list[float]:
    matrix = np.asarray([validate_feature_mapping(row, artifacts) for row in feature_rows], dtype=np.float64)
    scores = -artifacts.model.score_samples(matrix)
    return [float(value) for value in scores]


def warning_for(score: float, thresholds: dict[str, float]) -> str:
    if score <= thresholds["q95"]:
        return "normal_like_behaviour"
    if score <= thresholds["q975"]:
        return "deviation_warning"
    return "severe_anomaly_warning"


def extract_recording_feature_windows(recording_id: str, artifacts: ModelArtifacts) -> tuple[list[dict[str, float]], dict]:
    if not re.fullmatch(r"MOTOR-DC_[A-Za-z0-9_-]+", recording_id):
        raise ValueError("Invalid recording_id format")
    if not MANIFEST_PATH.is_file():
        raise FileNotFoundError("Dataset recording manifest is unavailable")
    with MANIFEST_PATH.open(newline="", encoding="utf-8-sig") as stream:
        manifest_rows = [row for row in csv.DictReader(stream) if row["recording_id"] == recording_id]
    if len(manifest_rows) != 1:
        raise KeyError("Recording ID was not found in the project manifest")
    manifest = manifest_rows[0]
    archive_ref = manifest["file_path"]
    if "::" not in archive_ref or not archive_ref.startswith("dataset/raw/open_DC_motor.zip::"):
        raise ValueError("Recording manifest archive reference is invalid")
    member = archive_ref.split("::", 1)[1]
    archive_path = PROJECT_ROOT / "dataset" / "raw" / "open_DC_motor.zip"
    if not archive_path.is_file():
        raise FileNotFoundError("The project recording archive is unavailable")

    # Import and call the existing Phase 2 ingestion/window/feature functions.
    src_path = str(PROJECT_ROOT / "src")
    if src_path not in sys.path:
        sys.path.insert(0, src_path)
    from extract_features import OVERLAP_FRACTION, WINDOW_SECONDS, complete_window_starts, extract_window
    from preprocess import inspect_recording, workbook_records

    with zipfile.ZipFile(archive_path, "r") as archive:
        if member not in archive.namelist():
            raise FileNotFoundError("Manifest recording is not present in the original ZIP archive")
        inspected, quality, samples = inspect_recording(archive, member, workbook_records())
    if samples is None or quality.get("recording_status") == "invalid_or_corrupt":
        raise ValueError("Recording is invalid or unreadable according to the Phase 2 quality checks")
    frequency = float(inspected["sampling_frequency"])
    window_size = int(round(WINDOW_SECONDS * frequency))
    step_size = int(round(window_size * (1.0 - OVERLAP_FRACTION)))
    starts = complete_window_starts(samples.shape[0], window_size, step_size)
    if not starts:
        raise ValueError("Recording does not contain a complete Phase 2 analysis window")
    feature_rows = []
    for start in starts:
        stop = start + window_size
        window = samples[start:stop]
        if window.shape[0] != window_size or not np.isfinite(window).all():
            raise ValueError(f"Phase 2 window at sample {start} is incomplete or contains nonfinite values")
        complete_features = extract_window(window, frequency)
        feature_rows.append({name: float(complete_features[name]) for name in artifacts.feature_columns})
    return feature_rows, {"recording_id": recording_id, "stage_id": manifest["stage_id"], "timestamp": manifest["timestamp"], "window_count": len(feature_rows)}
