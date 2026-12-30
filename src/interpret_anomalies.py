"""Interpret saved Phase 3 scores at recording level without fitting a model."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import joblib
import matplotlib
import numpy as np
import pandas as pd
import sklearn

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("MPLCONFIGDIR", str(ROOT / "results" / "phase4" / ".mplconfig"))
matplotlib.use("Agg")
import matplotlib.pyplot as plt


PHASE3 = ROOT / "results" / "phase3"
PHASE4 = ROOT / "results" / "phase4"
VIS = PHASE4 / "visualizations"
MODEL_PATH = ROOT / "models" / "isolation_forest.joblib"
FEATURE_COLUMNS_PATH = ROOT / "models" / "feature_columns.json"
CALIBRATION_PATH = ROOT / "models" / "anomaly_calibration.json"
SCORED_PATH = PHASE3 / "scored_windows.csv"
RECORDING_SUMMARY_PATH = PHASE3 / "recording_anomaly_summary.csv"
SPLIT_PATH = PHASE3 / "reference_group_split.csv"
STAGES = ("I", "II", "III", "IV")
COLORS = {"I": "#386cb0", "II": "#f0027f", "III": "#7fc97f", "IV": "#fdc086"}
WINDOW_LEVELS = ("q95", "q975", "q99")
RECORD_QUANTILES = {"q95": 0.95, "q975": 0.975, "q99": 0.99}


def longest_true_run(values: np.ndarray) -> int:
    longest = current = 0
    for value in values:
        current = current + 1 if bool(value) else 0
        longest = max(longest, current)
    return longest


def audit_model(scored: pd.DataFrame, feature_columns: list[str]) -> dict:
    model = joblib.load(MODEL_PATH)
    expected_score_samples = model.score_samples(scored[feature_columns].to_numpy(dtype=np.float64))
    stored_score_samples = scored["model_score_samples"].to_numpy(dtype=float)
    if model.n_features_in_ != len(feature_columns):
        raise ValueError("Saved model input count does not match feature_columns.json")
    if not np.allclose(expected_score_samples, stored_score_samples, rtol=0, atol=1e-12):
        raise ValueError("Saved per-window score_samples do not match the saved model")
    if not np.allclose(scored["anomaly_score"].to_numpy(dtype=float), -stored_score_samples, rtol=0, atol=1e-12):
        raise ValueError("Saved anomaly_score is not exactly -score_samples")
    if len(model.estimators_) != 1000:
        raise ValueError(f"Expected the existing 1,000-tree model; found {len(model.estimators_)}")
    return {
        "model_path": str(MODEL_PATH.relative_to(ROOT)),
        "model_sha256": hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest(),
        "n_estimators": len(model.estimators_),
        "n_features_in": int(model.n_features_in_),
        "contamination": model.contamination,
        "model_offset": float(model.offset_),
        "scikit_learn_version": sklearn.__version__,
        "stored_score_samples_verified_against_saved_model": True,
        "score_function": "IsolationForest.score_samples(X)",
        "anomaly_score_function": "-IsolationForest.score_samples(X)",
        "direction": "higher anomaly_score means more abnormal under this fitted reference model",
    }


def make_recording_interpretation(scored: pd.DataFrame, record_thresholds: dict[str, float]) -> pd.DataFrame:
    rows = []
    for (recording_id, stage_id, partition), group in scored.groupby(
        ["recording_id", "stage_id", "reference_partition"], sort=False
    ):
        group = group.sort_values("window_index")
        row = {
            "recording_id": recording_id,
            "stage_id": stage_id,
            "reference_partition": partition,
            "timestamp": group["timestamp"].iloc[0],
            "window_count": int(len(group)),
            "recording_median_anomaly_score": float(group["anomaly_score"].median()),
            "recording_mean_anomaly_score": float(group["anomaly_score"].mean()),
            "recording_max_anomaly_score": float(group["anomaly_score"].max()),
        }
        for level in WINDOW_LEVELS:
            values = group[f"anomalous_window_{level}"].astype(bool).to_numpy()
            row[f"anomalous_window_count_{level}"] = int(values.sum())
            row[f"anomalous_window_percent_{level}"] = float(values.mean() * 100)
            row[f"longest_consecutive_anomalous_windows_{level}"] = longest_true_run(values)
            row[f"any_anomalous_window_{level}"] = bool(values.any())
            row[f"all_windows_anomalous_{level}"] = bool(values.all())

        median_score = row["recording_median_anomaly_score"]
        if median_score <= record_thresholds["q95"]:
            level = "Normal-like behaviour"
        elif median_score <= record_thresholds["q975"]:
            level = "Deviation warning"
        else:
            level = "Severe anomaly warning"
        row["provisional_warning_level"] = level
        row["above_recording_median_q99"] = bool(median_score > record_thresholds["q99"])
        rows.append(row)
    return pd.DataFrame(rows)


def make_stage_summary(all_records: pd.DataFrame, evaluation_records: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for stage in STAGES:
        all_stage = all_records.loc[all_records.stage_id == stage]
        eval_stage = evaluation_records.loc[evaluation_records.stage_id == stage]
        row = {
            "stage_id": stage,
            "recordings_in_stage": int(len(all_stage)),
            "recordings_evaluated": int(len(eval_stage)),
            "evaluation_note": "Stage I calibration holdout only" if stage == "I" else "all stage recordings scored after fit",
            "median_recording_anomaly_score": float(eval_stage.recording_median_anomaly_score.median()),
            "mean_recording_anomaly_score": float(eval_stage.recording_median_anomaly_score.mean()),
            "q25_recording_anomaly_score": float(eval_stage.recording_median_anomaly_score.quantile(0.25)),
            "q75_recording_anomaly_score": float(eval_stage.recording_median_anomaly_score.quantile(0.75)),
        }
        for level in WINDOW_LEVELS:
            row[f"median_anomalous_window_percent_{level}"] = float(eval_stage[f"anomalous_window_percent_{level}"].median())
            row[f"mean_anomalous_window_percent_{level}"] = float(eval_stage[f"anomalous_window_percent_{level}"].mean())
            row[f"recordings_with_any_window_{level}"] = int(eval_stage[f"any_anomalous_window_{level}"].sum())
            row[f"recordings_with_2plus_consecutive_{level}"] = int(
                (eval_stage[f"longest_consecutive_anomalous_windows_{level}"] >= 2).sum()
            )
            row[f"recordings_with_all_3_windows_{level}"] = int(eval_stage[f"all_windows_anomalous_{level}"].sum())
        for level in ("Normal-like behaviour", "Deviation warning", "Severe anomaly warning"):
            slug = level.lower().replace(" ", "_").replace("-", "_")
            row[f"recordings_{slug}"] = int((eval_stage.provisional_warning_level == level).sum())
        row["recordings_above_recording_median_q99"] = int(eval_stage.above_recording_median_q99.sum())
        rows.append(row)
    return pd.DataFrame(rows)


def write_threshold_table(window_thresholds: dict[str, float], record_thresholds: dict[str, float],
                          ref_records: pd.DataFrame, ref_windows: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for level, threshold in window_thresholds.items():
        rows.append({
            "score_aggregation": "individual_window_score",
            "quantile": level,
            "threshold": threshold,
            "calibration_recordings": int(ref_records.recording_id.nunique()),
            "calibration_rows": int(len(ref_windows)),
            "reference_exceedances": int((ref_windows.anomaly_score > threshold).sum()),
            "reference_exceedance_percent": float((ref_windows.anomaly_score > threshold).mean() * 100),
            "note": "Phase 3 window-level empirical threshold; 1 s windows overlap by 50%",
        })
    for level, threshold in record_thresholds.items():
        rows.append({
            "score_aggregation": "median_window_score_per_recording",
            "quantile": level,
            "threshold": threshold,
            "calibration_recordings": int(ref_records.recording_id.nunique()),
            "calibration_rows": int(len(ref_records)),
            "reference_exceedances": int((ref_records.recording_median_anomaly_score > threshold).sum()),
            "reference_exceedance_percent": float((ref_records.recording_median_anomaly_score > threshold).mean() * 100),
            "note": "empirical quantile of 33 Stage I holdout recording medians; upper tails are coarse",
        })
    return pd.DataFrame(rows)


def plot_recording_scores(records: pd.DataFrame, record_thresholds: dict[str, float]) -> None:
    fig, ax = plt.subplots(figsize=(9, 6))
    for stage in STAGES:
        values = records.loc[records.stage_id == stage, "recording_median_anomaly_score"].to_numpy()
        x = STAGES.index(stage) + 1
        box = ax.boxplot([values], positions=[x], widths=0.55, patch_artist=True, showfliers=True,
                         medianprops={"color": "black", "linewidth": 1.4})
        box["boxes"][0].set_facecolor(COLORS[stage])
        box["boxes"][0].set_alpha(0.68)
        jitter = np.linspace(-0.12, 0.12, len(values)) if len(values) > 1 else np.array([0])
        ax.scatter(x + jitter, values, color=COLORS[stage], edgecolors="white", linewidths=0.35, s=20, alpha=0.75)
    ax.set_xticks(range(1, 5), ["Stage I\nholdout", "Stage II", "Stage III", "Stage IV"])
    ax.set_ylabel("Median anomaly score per recording")
    ax.set_title("Recording-level anomaly scores (overlapping windows aggregated)")
    for name, threshold in record_thresholds.items():
        ax.axhline(threshold, linestyle="--", linewidth=1, label=f"Stage I recording {name}: {threshold:.4f}")
    ax.legend(fontsize=8)
    ax.grid(axis="y", alpha=0.22)
    fig.tight_layout()
    fig.savefig(VIS / "recording_median_score_by_stage.png", dpi=170)
    plt.close(fig)


def plot_persistence(records: pd.DataFrame) -> None:
    fig, axes = plt.subplots(1, 3, figsize=(15, 5), sharey=True)
    for ax, level in zip(axes, WINDOW_LEVELS):
        for offset, stage in enumerate(STAGES):
            group = records.loc[records.stage_id == stage]
            counts = [int((group[f"longest_consecutive_anomalous_windows_{level}"] == n).sum()) for n in (0, 1, 2, 3)]
            bottom = 0
            for run_length, count, shade in zip((0, 1, 2, 3), counts, ("#d9d9d9", "#9ecae1", "#6baed6", "#2171b5")):
                ax.bar(offset, count, bottom=bottom, color=shade, width=0.68,
                       label=f"{run_length} consecutive" if offset == 0 else None)
                bottom += count
        ax.set_xticks(range(4), [f"Stage {s}" for s in STAGES], rotation=18)
        ax.set_title(f"{level.upper()} window cutoff")
        ax.set_ylabel("Recordings")
        ax.grid(axis="y", alpha=0.2)
    axes[0].legend(fontsize=8, title="Longest anomalous run")
    fig.suptitle("Persistence across three ordered, 50%-overlapping windows per recording")
    fig.tight_layout()
    fig.savefig(VIS / "window_anomaly_persistence.png", dpi=170)
    plt.close(fig)


def plot_warning_levels(records: pd.DataFrame) -> None:
    levels = ["Normal-like behaviour", "Deviation warning", "Severe anomaly warning"]
    colors = ["#78c679", "#fdae6b", "#e34a33"]
    fig, ax = plt.subplots(figsize=(9, 5.5))
    x = np.arange(len(STAGES))
    width = 0.25
    for index, (level, color) in enumerate(zip(levels, colors)):
        counts = [int((records.loc[records.stage_id == stage, "provisional_warning_level"] == level).sum()) for stage in STAGES]
        ax.bar(x + (index - 1) * width, counts, width, color=color, label=level)
    ax.set_xticks(x, ["Stage I holdout", "Stage II", "Stage III", "Stage IV"])
    ax.set_ylabel("Recording count")
    ax.set_title("Candidate reference-relative warning levels (not health labels)")
    ax.legend(fontsize=8)
    ax.grid(axis="y", alpha=0.2)
    fig.tight_layout()
    fig.savefig(VIS / "provisional_warning_level_counts.png", dpi=170)
    plt.close(fig)


def plot_recording_trend(records: pd.DataFrame, record_thresholds: dict[str, float]) -> None:
    data = records.copy()
    data["timestamp"] = pd.to_datetime(data["timestamp"], errors="coerce")
    fig, ax = plt.subplots(figsize=(12, 6))
    for stage in STAGES:
        group = data.loc[data.stage_id == stage].sort_values("timestamp")
        ax.scatter(group.timestamp, group.recording_median_anomaly_score, s=24, alpha=0.8,
                   color=COLORS[stage], label=f"Stage {stage}")
    for level in ("q95", "q975", "q99"):
        ax.axhline(record_thresholds[level], linestyle="--", linewidth=0.9,
                   label=f"Reference recording {level}: {record_thresholds[level]:.4f}")
    ax.set_xlabel("Recording timestamp")
    ax.set_ylabel("Median anomaly score per recording")
    ax.set_title("Recording-level score trend; Stage I uses calibration holdout only")
    ax.grid(alpha=0.2)
    ax.legend(fontsize=8, ncol=2)
    fig.autofmt_xdate()
    fig.tight_layout()
    fig.savefig(VIS / "recording_score_trend.png", dpi=170)
    plt.close(fig)


def main() -> None:
    PHASE4.mkdir(parents=True, exist_ok=True)
    VIS.mkdir(parents=True, exist_ok=True)
    scored = pd.read_csv(SCORED_PATH)
    phase3_recordings = pd.read_csv(RECORDING_SUMMARY_PATH)
    feature_info = json.loads(FEATURE_COLUMNS_PATH.read_text(encoding="utf-8"))
    calibration = json.loads(CALIBRATION_PATH.read_text(encoding="utf-8"))
    split = pd.read_csv(SPLIT_PATH)
    fit_ids = set(split.loc[split.partition == "fit", "recording_id"])
    holdout_ids = set(split.loc[split.partition == "calibration_holdout", "recording_id"])

    audit = audit_model(scored, feature_info["feature_columns"])
    if set(scored.loc[scored.stage_id == "I", "recording_id"]) != fit_ids | holdout_ids:
        raise ValueError("Stage I scoring rows do not match the saved group split")
    if fit_ids & holdout_ids:
        raise ValueError("Stage I fit and calibration IDs overlap")
    if not (scored.groupby("recording_id").size() == 3).all():
        raise ValueError("Expected three windows per recording in saved Phase 3 scores")

    window_thresholds = {name: float(value) for name, value in calibration["window_thresholds"].items()}
    ref_window_rows = scored.loc[scored.reference_partition == "stage_I_calibration_holdout"]
    ref_record_summary = phase3_recordings.loc[
        phase3_recordings.reference_partition == "stage_I_calibration_holdout"
    ].copy()
    record_thresholds = {
        level: float(ref_record_summary.recording_median_anomaly_score.quantile(quantile))
        for level, quantile in RECORD_QUANTILES.items()
    }
    # Keep the existing q95 value exact and explicitly verify aggregation consistency.
    existing_record_q95 = float(calibration["recording_median_thresholds"]["q95"])
    if not np.isclose(existing_record_q95, record_thresholds["q95"], rtol=0, atol=1e-12):
        raise ValueError("Recomputed Stage I recording-median q95 disagrees with Phase 3 calibration")
    record_thresholds["q95"] = existing_record_q95

    per_record = make_recording_interpretation(scored, record_thresholds)
    # Replace explicit threshold placeholders with the actual window-level cutoffs.
    for level, threshold in window_thresholds.items():
        per_record[f"window_threshold_{level}"] = threshold
    evaluated_records = per_record.loc[
        per_record.stage_id.ne("I") | per_record.reference_partition.eq("stage_I_calibration_holdout")
    ].copy()
    stage_summary = make_stage_summary(per_record, evaluated_records)
    threshold_table = write_threshold_table(window_thresholds, record_thresholds, ref_record_summary, ref_window_rows)

    # Verify that per-recording aggregation reproduces the Phase 3 saved medians.
    merged = per_record.merge(phase3_recordings[["recording_id", "recording_median_anomaly_score"]],
                              on="recording_id", suffixes=("_phase4", "_phase3"), validate="one_to_one")
    max_aggregation_delta = float(np.max(np.abs(
        merged.recording_median_anomaly_score_phase4 - merged.recording_median_anomaly_score_phase3
    )))
    if max_aggregation_delta > 1e-12:
        raise ValueError("Phase 4 recording medians do not reproduce Phase 3 summary")

    per_record.to_csv(PHASE4 / "recording_interpretation.csv", index=False)
    stage_summary.to_csv(PHASE4 / "stage_warning_summary.csv", index=False)
    threshold_table.to_csv(PHASE4 / "warning_thresholds.csv", index=False)
    audit.update({
        "phase3_thresholds": calibration["window_thresholds"],
        "recording_median_thresholds": record_thresholds,
        "stage_I_fit_recordings": len(fit_ids),
        "stage_I_calibration_holdout_recordings": len(holdout_ids),
        "scored_recordings": int(per_record.recording_id.nunique()),
        "scored_windows": int(len(scored)),
        "windows_per_recording": sorted(scored.groupby("recording_id").size().unique().tolist()),
        "maximum_recording_median_aggregation_delta_vs_phase3": max_aggregation_delta,
        "warning_levels_are_provisional_and_not_health_labels": True,
    })
    (PHASE4 / "model_score_audit.json").write_text(json.dumps(audit, indent=2) + "\n", encoding="utf-8")

    plot_recording_scores(evaluated_records, record_thresholds)
    plot_persistence(evaluated_records)
    plot_warning_levels(evaluated_records)
    plot_recording_trend(evaluated_records, record_thresholds)

    print(f"Audited saved model: {audit['n_estimators']} trees, {audit['n_features_in']} features; no fit performed")
    print(f"Recording summaries: {len(per_record)}; stage evaluation counts: {stage_summary[['stage_id','recordings_evaluated']].to_dict('records')}")
    print(f"Recording-median thresholds: {record_thresholds}")
    print(f"Created Phase 4 analysis under {PHASE4}")


if __name__ == "__main__":
    main()
