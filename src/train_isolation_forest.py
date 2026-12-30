"""Fit a Stage I-only Isolation Forest and score every Phase 2 feature window."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from scipy.stats import spearmanr
from sklearn.ensemble import IsolationForest
from sklearn.model_selection import GroupShuffleSplit


ROOT = Path(__file__).resolve().parents[1]
FEATURE_PATH = ROOT / "dataset" / "processed" / "feature_dataset.csv"
MANIFEST_PATH = ROOT / "dataset" / "processed" / "recording_manifest.csv"
QUALITY_PATH = ROOT / "dataset" / "processed" / "recording_quality_summary.csv"
MODELS_DIR = ROOT / "models"
RESULT_DIR = ROOT / "results" / "phase3"
METADATA_COLUMNS = [
    "recording_id", "file_path", "stage_id", "timestamp", "label_status",
    "window_index", "window_start_sample", "window_end_sample_exclusive", "window_start_seconds",
]
RANDOM_STATE = 42
HOLDOUT_FRACTION = 0.20
ESTIMATOR_CANDIDATES = (100, 250, 500, 1000, 2000)
WINDOW_QUANTILES = {"q95": 0.95, "q975": 0.975, "q99": 0.99}
RECORD_QUANTILES = {"q90": 0.90, "q95": 0.95}


def discover_features(frame: pd.DataFrame) -> tuple[list[str], dict[str, str]]:
    """Discover columns from the CSV and remove exact/algebraic redundancies."""
    missing_metadata = [column for column in METADATA_COLUMNS if column not in frame.columns]
    if missing_metadata:
        raise ValueError(f"Required metadata columns missing from feature CSV: {missing_metadata}")
    candidates = [column for column in frame.columns if column not in METADATA_COLUMNS]
    nonnumeric = [column for column in candidates if not pd.api.types.is_numeric_dtype(frame[column])]
    if nonnumeric:
        raise ValueError(f"Non-numeric candidate features found: {nonnumeric}")

    dropped: dict[str, str] = {}
    for column in candidates:
        if column.endswith("_peak_to_peak"):
            dropped[column] = "exactly maximum minus minimum; extrema are retained"
        elif column.endswith("_rms"):
            dropped[column] = "algebraically determined by mean and population standard deviation"
        elif column.endswith("_spectral_energy"):
            dropped[column] = "Parseval equivalent of variance for the demeaned window; standard deviation is retained"
    selected = [column for column in candidates if column not in dropped]
    if len(candidates) != 32 or len(selected) != 24:
        raise ValueError(f"Unexpected feature schema: found {len(candidates)} numeric columns; selected {len(selected)}")
    return selected, dropped


def build_model(n_estimators: int, contamination: str | float = "auto") -> IsolationForest:
    return IsolationForest(
        n_estimators=n_estimators,
        max_samples="auto",
        contamination=contamination,
        max_features=1.0,
        bootstrap=False,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )


def grouped_split(stage_one: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, list[str], list[str]]:
    splitter = GroupShuffleSplit(n_splits=1, test_size=HOLDOUT_FRACTION, random_state=RANDOM_STATE)
    train_idx, holdout_idx = next(splitter.split(stage_one, groups=stage_one["recording_id"]))
    training = stage_one.iloc[train_idx].copy()
    holdout = stage_one.iloc[holdout_idx].copy()
    train_ids = sorted(training["recording_id"].unique().tolist())
    holdout_ids = sorted(holdout["recording_id"].unique().tolist())
    if set(train_ids) & set(holdout_ids):
        raise AssertionError("recording leakage across grouped split")
    return training, holdout, train_ids, holdout_ids


def main() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    RESULT_DIR.mkdir(parents=True, exist_ok=True)
    frame = pd.read_csv(FEATURE_PATH)
    manifest = pd.read_csv(MANIFEST_PATH)
    quality = pd.read_csv(QUALITY_PATH)
    feature_columns, dropped_columns = discover_features(frame)

    if manifest["recording_id"].duplicated().any():
        raise ValueError("Manifest has duplicated recording IDs")
    if not set(frame["recording_id"]).issubset(set(manifest["recording_id"])):
        raise ValueError("Feature rows contain recording IDs missing from the manifest")
    if frame[feature_columns].isna().any().any() or not np.isfinite(frame[feature_columns].to_numpy(dtype=float)).all():
        raise ValueError("Selected model features contain missing or non-finite values")
    if set(frame["stage_id"].dropna().unique()) != {"I", "II", "III", "IV"}:
        raise ValueError(f"Unexpected stage IDs: {sorted(frame['stage_id'].dropna().unique())}")
    if not quality["recording_status"].eq("ok").all():
        raise ValueError("Phase 2 quality summary contains recordings requiring review")

    stage_one = frame.loc[frame["stage_id"] == "I"].copy()
    train_rows, holdout_rows, train_ids, holdout_ids = grouped_split(stage_one)
    training_correlation = train_rows[feature_columns].corr(method="pearson")
    correlation_rows = []
    correlation_drop: dict[str, str] = {}
    for left_index, left in enumerate(feature_columns):
        for right in feature_columns[left_index + 1:]:
            corr = float(training_correlation.loc[left, right])
            if abs(corr) >= 0.90:
                correlation_rows.append({
                    "feature_a": left, "feature_b": right, "pearson_r": corr,
                    "absolute_r": abs(corr), "removed_from_model": False,
                    "decision": "retained for distinct amplitude/shape interpretation",
                })
                if {left, right} == {"current_maximum", "current_crest_factor"} and abs(corr) >= 0.98:
                    correlation_drop["current_maximum"] = (
                        f"near-duplicate with current_crest_factor in Stage I training (Pearson r={corr:.4f}); "
                        "crest factor retained as normalized impulsiveness and current_minimum retained"
                    )
                    correlation_rows[-1]["removed_from_model"] = True
                    correlation_rows[-1]["decision"] = "current_maximum removed; current_crest_factor retained"
    feature_columns = [column for column in feature_columns if column not in correlation_drop]
    X_train = train_rows[feature_columns].to_numpy(dtype=np.float64)
    X_holdout = holdout_rows[feature_columns].to_numpy(dtype=np.float64)

    # Check tree-count stability on the same held-out Stage I recording groups.
    candidate_models: dict[int, IsolationForest] = {}
    candidate_scores: dict[int, np.ndarray] = {}
    for count in ESTIMATOR_CANDIDATES:
        candidate = build_model(count, contamination="auto")
        candidate.fit(X_train)
        candidate_models[count] = candidate
        candidate_scores[count] = -candidate.score_samples(X_holdout)
    reference_count = max(ESTIMATOR_CANDIDATES)
    reference_scores = candidate_scores[reference_count]
    stability_rows = []
    for count in ESTIMATOR_CANDIDATES:
        scores = candidate_scores[count]
        rank_corr = float(spearmanr(scores, reference_scores).statistic) if count != reference_count else 1.0
        stability_rows.append({
            "n_estimators": count,
            "holdout_median_anomaly_score": float(np.median(scores)),
            "holdout_q95_anomaly_score": float(np.quantile(scores, 0.95)),
            f"spearman_score_rank_vs_{reference_count}_trees": rank_corr,
            f"mean_absolute_score_difference_vs_{reference_count}": float(np.mean(np.abs(scores - reference_scores))),
        })
    stability_key = f"spearman_score_rank_vs_{reference_count}_trees"
    stable_candidates = [row["n_estimators"] for row in stability_rows if row[stability_key] >= 0.995]
    selected_estimators = min(stable_candidates) if stable_candidates else reference_count
    model = candidate_models[selected_estimators]

    # Inspect sklearn's contamination offset separately; it does not supply labels.
    contamination_rows = []
    for contamination in ("auto", 0.01, 0.025, 0.05):
        candidate = build_model(selected_estimators, contamination=contamination)
        candidate.fit(X_train)
        train_pred = candidate.predict(X_train)
        holdout_pred = candidate.predict(X_holdout)
        contamination_rows.append({
            "contamination_setting": contamination,
            "model_offset": float(candidate.offset_),
            "fit_stage_I_training_percent_predicted_outlier": float(np.mean(train_pred == -1) * 100),
            "heldout_stage_I_percent_predicted_outlier": float(np.mean(holdout_pred == -1) * 100),
            "interpretation": "unsupervised offset sensitivity only; not a validated fault rate",
        })

    all_scores = -model.score_samples(frame[feature_columns].to_numpy(dtype=np.float64))
    scored = frame[METADATA_COLUMNS + feature_columns].copy()
    scored["reference_partition"] = np.where(
        scored["stage_id"].eq("I"),
        np.where(scored["recording_id"].isin(train_ids), "stage_I_fit", "stage_I_calibration_holdout"),
        "unlabelled_stage_" + scored["stage_id"].astype(str),
    )
    scored["model_score_samples"] = -all_scores
    scored["anomaly_score"] = all_scores

    holdout_scores = scored.loc[scored["reference_partition"] == "stage_I_calibration_holdout", "anomaly_score"].to_numpy()
    window_thresholds = {name: float(np.quantile(holdout_scores, quantile)) for name, quantile in WINDOW_QUANTILES.items()}
    for name, threshold in window_thresholds.items():
        scored[f"anomalous_window_{name}"] = scored["anomaly_score"] > threshold

    # Recording medians are the grouped calibration unit; overlapping windows
    # are not counted as independent motor runs for this reference threshold.
    recording_scores = scored.groupby(["recording_id", "stage_id", "reference_partition"], as_index=False).agg(
        recording_median_anomaly_score=("anomaly_score", "median"),
        recording_mean_anomaly_score=("anomaly_score", "mean"),
        recording_max_anomaly_score=("anomaly_score", "max"),
        window_count=("anomaly_score", "size"),
        timestamp=("timestamp", "first"),
    )
    holdout_record_medians = recording_scores.loc[
        recording_scores["reference_partition"] == "stage_I_calibration_holdout", "recording_median_anomaly_score"
    ].to_numpy()
    record_thresholds = {
        name: float(np.quantile(holdout_record_medians, quantile))
        for name, quantile in RECORD_QUANTILES.items()
    }
    for name, threshold in record_thresholds.items():
        recording_scores[f"anomalous_recording_{name}"] = recording_scores["recording_median_anomaly_score"] > threshold

    # Add recording aggregation flags for any window threshold.
    window_any = scored.groupby("recording_id")[[f"anomalous_window_{name}" for name in window_thresholds]].max().reset_index()
    recording_scores = recording_scores.merge(window_any, on="recording_id", how="left", validate="one_to_one")

    # Stage I scores from fit recordings are deliberately excluded from stage
    # comparison metrics; only grouped holdout recordings represent reference evaluation.
    evaluated = scored.loc[
        scored["stage_id"].ne("I") | scored["reference_partition"].eq("stage_I_calibration_holdout")
    ].copy()
    evaluated_records = recording_scores.loc[
        recording_scores["stage_id"].ne("I") | recording_scores["reference_partition"].eq("stage_I_calibration_holdout")
    ].copy()
    stage_rows = []
    for stage in ("I", "II", "III", "IV"):
        window_group = evaluated.loc[evaluated["stage_id"] == stage]
        record_group = evaluated_records.loc[evaluated_records["stage_id"] == stage]
        row: dict[str, Any] = {
            "stage_id": stage,
            "all_stage_windows": int((scored["stage_id"] == stage).sum()),
            "evaluated_windows": int(len(window_group)),
            "all_stage_recordings": int(frame.loc[frame["stage_id"] == stage, "recording_id"].nunique()),
            "evaluated_recordings": int(record_group["recording_id"].nunique()),
            "median_window_anomaly_score": float(window_group["anomaly_score"].median()),
            "mean_window_anomaly_score": float(window_group["anomaly_score"].mean()),
            "q05_window_anomaly_score": float(window_group["anomaly_score"].quantile(0.05)),
            "q95_window_anomaly_score": float(window_group["anomaly_score"].quantile(0.95)),
            "median_recording_median_anomaly_score": float(record_group["recording_median_anomaly_score"].median()),
            "median_recording_max_anomaly_score": float(record_group["recording_max_anomaly_score"].median()),
        }
        for name in window_thresholds:
            row[f"threshold_{name}"] = window_thresholds[name]
            row[f"anomalous_window_percent_{name}"] = float(window_group[f"anomalous_window_{name}"].mean() * 100)
        for name in record_thresholds:
            row[f"recording_median_threshold_{name}"] = record_thresholds[name]
            row[f"anomalous_recording_percent_{name}"] = float(record_group[f"anomalous_recording_{name}"].mean() * 100)
        stage_rows.append(row)

    calibration_rows = []
    for name, quantile in WINDOW_QUANTILES.items():
        threshold = window_thresholds[name]
        calibration_rows.append({
            "calibration_unit": "heldout_stage_I_window_score",
            "quantile": quantile,
            "threshold": threshold,
            "heldout_recordings": len(holdout_ids),
            "heldout_windows": len(holdout_rows),
            "holdout_window_exceedance_percent": float(np.mean(holdout_scores > threshold) * 100),
            "note": "empirical reference-tail sensitivity; windows overlap within recording",
        })
    for name, quantile in RECORD_QUANTILES.items():
        threshold = record_thresholds[name]
        calibration_rows.append({
            "calibration_unit": "heldout_stage_I_recording_median_score",
            "quantile": quantile,
            "threshold": threshold,
            "heldout_recordings": len(holdout_ids),
            "heldout_windows": len(holdout_rows),
            "holdout_window_exceedance_percent": float(np.mean(holdout_record_medians > threshold) * 100),
            "note": "empirical recording-level reference tail; recording medians aggregate overlapping windows",
        })

    # Record-level Stage I fit/holdout membership is retained for auditability.
    split_rows = ([{"recording_id": rid, "stage_id": "I", "partition": "fit"} for rid in train_ids]
                  + [{"recording_id": rid, "stage_id": "I", "partition": "calibration_holdout"} for rid in holdout_ids])

    model_path = MODELS_DIR / "isolation_forest.joblib"
    columns_path = MODELS_DIR / "feature_columns.json"
    calibration_path = MODELS_DIR / "anomaly_calibration.json"
    joblib.dump(model, model_path)
    feature_info = {
        "feature_columns": feature_columns,
        "excluded_redundant_columns": {**dropped_columns, **correlation_drop},
        "metadata_columns_not_used_as_model_features": METADATA_COLUMNS,
        "candidate_numeric_feature_count": 32,
        "selected_feature_count": len(feature_columns),
        "feature_selection_rule": "Exclude exact peak_to_peak-from-extrema columns, RMS derived from mean/std, and Parseval spectral energy equivalent to variance; keep other signal features.",
    }
    columns_path.write_text(json.dumps(feature_info, indent=2) + "\n", encoding="utf-8")
    calibration_info = {
        "model_score_definition": "anomaly_score = -IsolationForest.score_samples; larger values are more anomalous",
        "model_parameters": {
            "n_estimators": selected_estimators,
            "max_samples": "auto",
            "contamination": "auto",
            "max_features": 1.0,
            "bootstrap": False,
            "random_state": RANDOM_STATE,
            "n_jobs": -1,
        },
        "group_split": {"method": "GroupShuffleSplit", "test_size": HOLDOUT_FRACTION,
                        "random_state": RANDOM_STATE, "group_column": "recording_id"},
        "scikit_learn_version": sklearn.__version__,
        "stage_I_fit_recording_count": len(train_ids),
        "stage_I_fit_window_count": len(train_rows),
        "stage_I_calibration_recording_count": len(holdout_ids),
        "stage_I_calibration_window_count": len(holdout_rows),
        "window_thresholds": window_thresholds,
        "recording_median_thresholds": record_thresholds,
        "window_quantiles": WINDOW_QUANTILES,
        "recording_quantiles": RECORD_QUANTILES,
        "threshold_source": "Stage I calibration-holdout recordings only; group split by recording_id",
        "stage_I_fit_recordings": train_ids,
        "stage_I_calibration_holdout_recordings": holdout_ids,
        "note": "reference-tail thresholds are exploratory operating points, not verified health/fault boundaries",
    }
    calibration_path.write_text(json.dumps(calibration_info, indent=2) + "\n", encoding="utf-8")

    scored.to_csv(RESULT_DIR / "scored_windows.csv", index=False)
    recording_scores.to_csv(RESULT_DIR / "recording_anomaly_summary.csv", index=False)
    pd.DataFrame(stage_rows).to_csv(RESULT_DIR / "stage_comparison.csv", index=False)
    pd.DataFrame(stability_rows).to_csv(RESULT_DIR / "estimator_stability.csv", index=False)
    pd.DataFrame(contamination_rows).to_csv(RESULT_DIR / "contamination_sensitivity.csv", index=False)
    pd.DataFrame(calibration_rows).to_csv(RESULT_DIR / "calibration_thresholds.csv", index=False)
    pd.DataFrame(split_rows).to_csv(RESULT_DIR / "reference_group_split.csv", index=False)
    pd.DataFrame(correlation_rows).to_csv(RESULT_DIR / "stage_I_training_high_correlations.csv", index=False)

    print(f"Feature columns discovered: 32; selected: {len(feature_columns)}")
    print(f"Stage I recording groups: fit={len(train_ids)}, calibration_holdout={len(holdout_ids)}")
    print(f"Selected n_estimators={selected_estimators}; fitted only on {len(train_ids)} Stage I recordings / {len(train_rows)} windows")
    print("Stage comparison (Stage I uses calibration holdout only):")
    print(pd.DataFrame(stage_rows)[["stage_id", "all_stage_windows", "evaluated_windows", "median_window_anomaly_score",
                                    "anomalous_window_percent_q95", "anomalous_recording_percent_q95"]].to_string(index=False))
    print(f"Saved model and Phase 3 outputs under {MODELS_DIR} and {RESULT_DIR}; sklearn={sklearn.__version__}")


if __name__ == "__main__":
    main()
