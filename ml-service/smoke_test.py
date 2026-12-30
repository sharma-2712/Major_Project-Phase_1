"""Smoke-check FastAPI model endpoints against existing project artifacts/data."""

import csv
import json
from pathlib import Path

from fastapi.testclient import TestClient

from main import app
from predictor import PROJECT_ROOT, warning_for

features_path = PROJECT_ROOT / "models" / "feature_columns.json"
window_path = PROJECT_ROOT / "dataset" / "processed" / "feature_dataset.csv"
score_path = PROJECT_ROOT / "results" / "phase3" / "scored_windows.csv"
record_summary_path = PROJECT_ROOT / "results" / "phase3" / "recording_anomaly_summary.csv"
recording_id = "MOTOR-DC_2020_12_02_17_25_04_Analogico"

feature_columns = json.loads(features_path.read_text(encoding="utf-8-sig"))["feature_columns"]
with window_path.open(newline="", encoding="utf-8-sig") as stream:
    window = next(row for row in csv.DictReader(stream) if row["recording_id"] == recording_id and row["window_index"] == "0")
feature_payload = {column: float(window[column]) for column in feature_columns}
with score_path.open(newline="", encoding="utf-8-sig") as stream:
    saved_window_score = next(float(row["anomaly_score"]) for row in csv.DictReader(stream) if row["recording_id"] == recording_id and row["window_index"] == "0")
with record_summary_path.open(newline="", encoding="utf-8-sig") as stream:
    saved_record_score = next(float(row["recording_median_anomaly_score"]) for row in csv.DictReader(stream) if row["recording_id"] == recording_id)

with TestClient(app) as client:
    health = client.get("/health")
    assert health.status_code == 200 and health.json()["model_loaded"] is True
    info = client.get("/model/info").json()
    assert info["n_features"] == 23 and info["n_estimators"] == 1000
    recording_thresholds = info["thresholds"]["recording_median"]
    assert recording_thresholds["q95"] == 0.5107014124718938
    assert recording_thresholds["q975"] == 0.5437475950083304
    assert warning_for(recording_thresholds["q95"], recording_thresholds) == "normal_like_behaviour"
    assert warning_for(recording_thresholds["q95"] + 1e-9, recording_thresholds) == "deviation_warning"
    assert warning_for(recording_thresholds["q975"], recording_thresholds) == "deviation_warning"
    assert warning_for(recording_thresholds["q975"] + 1e-9, recording_thresholds) == "severe_anomaly_warning"

    predicted = client.post("/predict", json={"features": feature_payload})
    assert predicted.status_code == 200, predicted.text
    assert __import__("math").isfinite(predicted.json()["anomaly_score"])
    assert abs(predicted.json()["anomaly_score"] - saved_window_score) < 1e-12

    reordered = dict(reversed(list(feature_payload.items())))
    assert client.post("/predict", json={"features": reordered}).status_code == 422
    missing = dict(feature_payload)
    missing.pop(feature_columns[0])
    assert client.post("/predict", json={"features": missing}).status_code == 422

    recording = client.post("/predict/recording", json={"recording_id": recording_id})
    assert recording.status_code == 200, recording.text
    assert recording.json()["window_count"] == 3
    assert __import__("math").isfinite(recording.json()["anomaly_score"])
    assert abs(recording.json()["anomaly_score"] - saved_record_score) < 1e-12
    print("PASS FastAPI health and model metadata")
    print("PASS ordered 23-feature prediction matches saved Phase 3 window score")
    print("PASS missing and reordered features are rejected")
    print("PASS raw HDF5 recording uses Phase 2 pipeline and matches saved recording median")
    print("PASS finite scores and all three provisional warning bands follow Phase 4 thresholds")
