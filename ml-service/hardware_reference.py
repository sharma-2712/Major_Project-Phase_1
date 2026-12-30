import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[1]
REFERENCE_DIR = PROJECT_ROOT / 'models' / 'hardware_live'
MODEL_PATH = REFERENCE_DIR / 'isolation_forest.joblib'
INFO_PATH = REFERENCE_DIR / 'reference_info.json'
FEATURES = ('vibration_rms_g', 'vibration_p2p_g')


@dataclass(frozen=True)
class HardwareReference:
    model: object
    info: dict


def load_hardware_reference() -> HardwareReference:
    if not MODEL_PATH.is_file() or not INFO_PATH.is_file():
        raise FileNotFoundError('A hardware reference has not been calibrated.')
    info = json.loads(INFO_PATH.read_text(encoding='utf-8'))
    if info.get('feature_columns') != list(FEATURES):
        raise ValueError('Hardware reference feature list is not compatible.')
    model = joblib.load(MODEL_PATH)
    if int(getattr(model, 'n_features_in_', -1)) != len(FEATURES):
        raise ValueError('Hardware reference model input width is not compatible.')
    thresholds = info.get('thresholds', {})
    if not all(np.isfinite(float(thresholds[key])) for key in ('q95', 'q99')):
        raise ValueError('Hardware reference thresholds are missing or invalid.')
    return HardwareReference(model=model, info=info)


def score_hardware_reading(reading: dict, reference: HardwareReference) -> dict:
    values = []
    for name in FEATURES:
        value = reading.get(name)
        if value is None or isinstance(value, bool) or not isinstance(value, (int, float)) or not np.isfinite(value):
            raise ValueError(f'{name} must be a finite numeric measurement.')
        if value < 0:
            raise ValueError(f'{name} must be nonnegative.')
        values.append(float(value))
    score = float(-reference.model.score_samples(np.asarray([values], dtype=np.float64))[0])
    thresholds = reference.info['thresholds']
    if score <= thresholds['q95']:
        level = 'within_reference'
    elif score <= thresholds['q99']:
        level = 'deviation_warning'
    else:
        level = 'severe_deviation_warning'
    return {
        'anomaly_score': score,
        'warning_level': level,
        'thresholds': thresholds,
        'model_version': reference.info['model_version'],
        'warning_is_provisional': True,
        'scope': 'ADXL345 vibration summaries relative to a user-provided steady reference run',
    }


def hardware_model_info(reference: HardwareReference) -> dict:
    info = reference.info
    return {
        'available': True,
        'status': 'ready',
        'algorithm': 'IsolationForest',
        'feature_columns': info['feature_columns'],
        'fit_sample_count': info['fit_sample_count'],
        'calibration_sample_count': info['calibration_sample_count'],
        'fit_run_id': info['fit_run_id'],
        'calibration_run_id': info['calibration_run_id'],
        'thresholds': info['thresholds'],
        'model_version': info['model_version'],
        'warning_limitations': 'Provisional deviation from a user-provided steady reference run; not a validated fault diagnosis.',
    }
