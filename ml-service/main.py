from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from predictor import (
    ModelArtifacts,
    extract_recording_feature_windows,
    load_model_artifacts,
    score_feature_windows,
    warning_for,
)
from hardware_reference import HardwareReference, hardware_model_info, load_hardware_reference, score_hardware_reading
from schemas import FeaturePredictionRequest, HardwareSignalRequest, RecordingPredictionRequest

artifacts: ModelArtifacts | None = None
load_error: str | None = None
hardware_reference: HardwareReference | None = None
hardware_reference_error = 'hardware_reference_not_calibrated'


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global artifacts, load_error, hardware_reference, hardware_reference_error
    try:
        artifacts = load_model_artifacts()
        load_error = None
    except Exception as exc:
        artifacts = None
        load_error = str(exc)
    try:
        hardware_reference = load_hardware_reference()
        hardware_reference_error = ''
    except FileNotFoundError:
        hardware_reference = None
        hardware_reference_error = 'hardware_reference_not_calibrated'
    except Exception:
        hardware_reference = None
        hardware_reference_error = 'hardware_reference_load_failed'
    yield


app = FastAPI(title="Motor Health ML Service", version="0.2.0", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"status": "error", "code": "validation_error", "message": str(exc.errors())})


def require_artifacts() -> ModelArtifacts:
    if artifacts is None:
        raise HTTPException(status_code=503, detail={"code": "model_unavailable", "message": load_error or "Model artifacts are unavailable"})
    return artifacts


def reference_thresholds(model: ModelArtifacts, aggregation: str) -> dict[str, float]:
    if aggregation == "recording_median":
        return model.recording_thresholds
    values = model.calibration.get("window_thresholds", {})
    return {key: float(values[key]) for key in ("q95", "q975", "q99")}


@app.get("/health")
@app.get("/api/health", include_in_schema=False)
def health():
    if artifacts is None:
        return {"status": "degraded", "model_loaded": False, "error": load_error}
    return {"status": "ok", "model_loaded": True, "model_type": artifacts.model_type,
            "n_features": artifacts.n_features, "n_estimators": artifacts.n_estimators,
            "model_version": artifacts.model_version}


@app.get("/model/info")
def model_info():
    model = require_artifacts()
    calibration = model.calibration
    return {
        "status": "ok",
        "algorithm": model.model_type,
        "n_estimators": model.n_estimators,
        "n_features": model.n_features,
        "feature_columns": model.feature_columns,
        "model_version": model.model_version,
        "score_function": "anomaly_score = -IsolationForest.score_samples(X)",
        "score_direction": "higher_is_more_anomalous",
        "training_recordings": calibration.get("stage_I_fit_recording_count"),
        "training_windows": calibration.get("stage_I_fit_window_count"),
        "holdout_recordings": calibration.get("stage_I_calibration_recording_count"),
        "spearman_score_rank_vs_2000_trees": model.spearman_score_rank,
        "thresholds": {
            "window": calibration.get("window_thresholds", {}),
            "recording_median": model.recording_thresholds,
            "warning_semantics": {
                "normal_like_behaviour": "score <= recording q95",
                "deviation_warning": "recording q95 < score <= recording q97.5",
                "severe_anomaly_warning": "score > recording q97.5",
            },
        },
        "warning_limitations": "Provisional reference-relative indicators; not validated physical fault diagnoses.",
    }


@app.get('/hardware/model/info')
def hardware_model_info_endpoint():
    if hardware_reference is None:
        return {'status': 'not_ready', 'data': {'available': False, 'reason': hardware_reference_error}}
    return {'status': 'ok', 'data': hardware_model_info(hardware_reference)}


@app.post('/hardware/predict')
def predict_hardware(request: HardwareSignalRequest):
    if hardware_reference is None:
        raise HTTPException(status_code=503, detail={'code': hardware_reference_error, 'message': 'A hardware vibration reference has not been calibrated from real baseline runs.'})
    try:
        result = score_hardware_reading(request.model_dump(), hardware_reference)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={'code': 'invalid_hardware_signal', 'message': str(exc)}) from exc
    return {'status': 'ok', 'data': result}


@app.post("/predict")
def predict(request: FeaturePredictionRequest):
    model = require_artifacts()
    try:
        scores = score_feature_windows([request.features], model)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "invalid_features", "message": str(exc)}) from exc
    score = scores[0]
    thresholds = reference_thresholds(model, "window")
    return {"status": "ok", "aggregation": "single_window", "anomaly_score": score,
            "warning_level": warning_for(score, thresholds), "thresholds": thresholds,
            "model_version": model.model_version,
            "warning_is_provisional": True}


@app.post("/predict/recording")
def predict_recording(request: RecordingPredictionRequest):
    model = require_artifacts()
    try:
        feature_rows, metadata = extract_recording_feature_windows(request.recording_id, model)
        scores = score_feature_windows(feature_rows, model)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"code": "recording_not_found", "message": str(exc)}) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail={"code": "recording_data_unavailable", "message": str(exc)}) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail={"code": "recording_invalid", "message": str(exc)}) from exc
    median_score = float(__import__("numpy").median(scores))
    thresholds = reference_thresholds(model, "recording_median")
    return {"status": "ok", **metadata, "aggregation": "median_window_score_per_recording",
            "anomaly_score": median_score, "window_anomaly_scores": scores,
            "window_anomalous_percent_q95": 100.0 * sum(s > float(model.calibration["window_thresholds"]["q95"]) for s in scores) / len(scores),
            "warning_level": warning_for(median_score, thresholds), "thresholds": thresholds,
            "model_version": model.model_version, "warning_is_provisional": True}
