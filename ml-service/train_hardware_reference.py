import argparse
import csv
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest

from hardware_reference import FEATURES, REFERENCE_DIR

MIN_ROWS_PER_RUN = 100


def read_run(path: Path, expected_role: str) -> tuple[list[dict], str]:
    if not path.is_file():
        raise FileNotFoundError(f'Captured reference CSV not found: {path}')
    with path.open(newline='', encoding='utf-8-sig') as stream:
        reader = csv.DictReader(stream)
        required = {'run_id', 'role', 'device_id', 'boot_id', 'timestamp_ms', 'server_received_at', *FEATURES, 'adxl345_status'}
        if not required.issubset(set(reader.fieldnames or [])):
            raise ValueError(f'{path.name} does not contain all required capture columns.')
        rows = list(reader)
    run_ids = {row['run_id'] for row in rows}
    if len(run_ids) != 1:
        raise ValueError(f'{path.name} must contain exactly one run_id.')
    run_id = next(iter(run_ids))
    if not rows or any(row['role'] != expected_role for row in rows):
        raise ValueError(f'{path.name} must contain records with role={expected_role}.')
    if len(rows) < MIN_ROWS_PER_RUN:
        raise ValueError(f'{path.name} has {len(rows)} rows; at least {MIN_ROWS_PER_RUN} are required.')
    if any(row['boot_id'] == 'legacy' or not row['boot_id'] for row in rows):
        raise ValueError(f'{path.name} contains legacy firmware records without boot_id; upload the current integrated sketch and capture again.')
    if any(not row['adxl345_status'].startswith('sampled_0x53') for row in rows):
        raise ValueError(f'{path.name} contains an ADXL345 unavailable status.')
    matrix = np.asarray([[float(row[name]) for name in FEATURES] for row in rows], dtype=np.float64)
    if matrix.shape != (len(rows), len(FEATURES)) or not np.isfinite(matrix).all() or (matrix < 0).any():
        raise ValueError(f'{path.name} has missing, nonfinite, or negative vibration summaries.')
    return rows, run_id


def main() -> int:
    parser = argparse.ArgumentParser(description='Train a separate hardware vibration reference model from two real, steady reference captures.')
    parser.add_argument('--fit-csv', required=True, type=Path)
    parser.add_argument('--calibration-csv', required=True, type=Path)
    args = parser.parse_args()
    fit_rows, fit_run_id = read_run(args.fit_csv, 'fit')
    calibration_rows, calibration_run_id = read_run(args.calibration_csv, 'calibration')
    if fit_run_id == calibration_run_id:
        raise ValueError('Fit and calibration must come from different capture runs.')
    fit_keys = {(row['device_id'], row['boot_id'], row['timestamp_ms']) for row in fit_rows}
    calibration_keys = {(row['device_id'], row['boot_id'], row['timestamp_ms']) for row in calibration_rows}
    if fit_keys.intersection(calibration_keys):
        raise ValueError('Fit and calibration runs overlap in device/boot/timestamp identities.')
    fit = np.asarray([[float(row[name]) for name in FEATURES] for row in fit_rows], dtype=np.float64)
    calibration = np.asarray([[float(row[name]) for name in FEATURES] for row in calibration_rows], dtype=np.float64)
    model = IsolationForest(n_estimators=500, contamination='auto', random_state=42, n_jobs=-1)
    model.fit(fit)
    calibration_scores = -model.score_samples(calibration)
    thresholds = {'q95': float(np.quantile(calibration_scores, 0.95)), 'q99': float(np.quantile(calibration_scores, 0.99))}
    REFERENCE_DIR.mkdir(parents=True, exist_ok=True)
    model_path = REFERENCE_DIR / 'isolation_forest.joblib'
    info_path = REFERENCE_DIR / 'reference_info.json'
    joblib.dump(model, model_path)
    model_hash = hashlib.sha256(model_path.read_bytes()).hexdigest()[:16]
    info = {
        'status': 'provisional_reference',
        'model_version': model_hash,
        'trained_at_utc': datetime.now(timezone.utc).isoformat(),
        'algorithm': 'IsolationForest',
        'n_estimators': 500,
        'random_state': 42,
        'contamination': 'auto',
        'feature_columns': list(FEATURES),
        'fit_sample_count': len(fit_rows),
        'calibration_sample_count': len(calibration_rows),
        'fit_run_id': fit_run_id,
        'calibration_run_id': calibration_run_id,
        'thresholds': thresholds,
        'calibration_exceedance_percent': {
            key: float(np.mean(calibration_scores > threshold) * 100) for key, threshold in thresholds.items()
        },
        'scope': 'Two ADXL345 vibration summaries per actual ESP32 record; ACS712 is excluded because its accuracy is unverified; DHT11 is ambient only.',
        'warning_limitations': 'Provisional reference-relative deviations only. No confirmed physical fault labels or diagnosis.',
    }
    info_path.write_text(json.dumps(info, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'model_path': str(model_path), 'info_path': str(info_path), **{k: info[k] for k in ('model_version', 'fit_sample_count', 'calibration_sample_count', 'thresholds', 'calibration_exceedance_percent')}}))
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f'Hardware reference training failed: {error}', file=sys.stderr)
        raise SystemExit(1)
