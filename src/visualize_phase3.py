"""Visualize exploratory Isolation Forest scores and PCA projections."""

from __future__ import annotations

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("MPLCONFIGDIR", str(ROOT / "results" / "phase3" / ".mplconfig"))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler


RESULT_DIR = ROOT / "results" / "phase3"
VIS_DIR = RESULT_DIR / "visualizations"
SCORED_PATH = RESULT_DIR / "scored_windows.csv"
RECORD_PATH = RESULT_DIR / "recording_anomaly_summary.csv"
CALIBRATION_PATH = ROOT / "models" / "anomaly_calibration.json"
COLUMN_PATH = ROOT / "models" / "feature_columns.json"
SPLIT_PATH = RESULT_DIR / "reference_group_split.csv"
COLORS = {"I": "#386cb0", "II": "#f0027f", "III": "#7fc97f", "IV": "#fdc086"}


def metadata_for_plot() -> tuple[list[str], dict, set[str]]:
    feature_info = json.loads(COLUMN_PATH.read_text(encoding="utf-8"))
    calibration = json.loads(CALIBRATION_PATH.read_text(encoding="utf-8"))
    split = pd.read_csv(SPLIT_PATH)
    train_ids = set(split.loc[split["partition"] == "fit", "recording_id"])
    return feature_info["feature_columns"], calibration, train_ids


def score_distribution(scored: pd.DataFrame, calibration: dict) -> None:
    evaluation = scored.loc[
        scored["stage_id"].ne("I") | scored["reference_partition"].eq("stage_I_calibration_holdout")
    ]
    fig, ax = plt.subplots(figsize=(10, 6))
    for stage in ("I", "II", "III", "IV"):
        values = evaluation.loc[evaluation["stage_id"] == stage, "anomaly_score"]
        ax.hist(values, bins=24, density=True, alpha=0.4, color=COLORS[stage], label=f"Stage {stage} (n={len(values)})")
    for name, threshold in calibration["window_thresholds"].items():
        ax.axvline(threshold, linestyle="--", linewidth=1, label=f"Reference {name}: {threshold:.4f}")
    ax.set_xlabel("Anomaly score = −score_samples (higher is more anomalous)")
    ax.set_ylabel("Density")
    ax.set_title("Isolation Forest score distributions\nStage I shows calibration holdout only")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.2)
    fig.tight_layout()
    fig.savefig(VIS_DIR / "anomaly_score_distribution.png", dpi=170)
    plt.close(fig)


def stage_score_comparison(scored: pd.DataFrame) -> None:
    evaluation = scored.loc[
        scored["stage_id"].ne("I") | scored["reference_partition"].eq("stage_I_calibration_holdout")
    ]
    fig, ax = plt.subplots(figsize=(9, 6))
    data = [evaluation.loc[evaluation["stage_id"] == stage, "anomaly_score"].to_numpy()
            for stage in ("I", "II", "III", "IV")]
    box = ax.boxplot(data, tick_labels=["Stage I\ncalibration holdout", "Stage II", "Stage III", "Stage IV"],
                     showfliers=True, patch_artist=True, medianprops={"color": "black", "linewidth": 1.4})
    for patch, stage in zip(box["boxes"], ("I", "II", "III", "IV")):
        patch.set_facecolor(COLORS[stage])
        patch.set_alpha(0.7)
    ax.set_ylabel("Anomaly score (higher is more anomalous)")
    ax.set_title("Window anomaly scores by experimental stage")
    ax.grid(axis="y", alpha=0.25)
    fig.tight_layout()
    fig.savefig(VIS_DIR / "stagewise_anomaly_score_comparison.png", dpi=170)
    plt.close(fig)


def anomaly_percentages(scored: pd.DataFrame, records: pd.DataFrame) -> None:
    evaluation = scored.loc[
        scored["stage_id"].ne("I") | scored["reference_partition"].eq("stage_I_calibration_holdout")
    ]
    stages = ("I", "II", "III", "IV")
    levels = ("q95", "q975", "q99")
    fig, axes = plt.subplots(1, 2, figsize=(12, 5))
    x = np.arange(len(stages))
    width = 0.24
    for index, level in enumerate(levels):
        values = [evaluation.loc[evaluation.stage_id == stage, f"anomalous_window_{level}"].mean() * 100
                  for stage in stages]
        axes[0].bar(x + (index - 1) * width, values, width, label=level.upper())
    axes[0].set_xticks(x, [f"Stage {stage}" for stage in stages])
    axes[0].set_ylim(0, 105)
    axes[0].set_ylabel("Anomalous windows (%)")
    axes[0].set_title("Window flags at held-out reference quantiles")
    axes[0].legend(title="Stage I holdout tail")
    axes[0].grid(axis="y", alpha=0.2)

    eval_records = records.loc[
        records["stage_id"].ne("I") | records["reference_partition"].eq("stage_I_calibration_holdout")
    ]
    levels_r = ("q90", "q95")
    for index, level in enumerate(levels_r):
        values = [eval_records.loc[eval_records.stage_id == stage, f"anomalous_recording_{level}"].mean() * 100
                  for stage in stages]
        axes[1].bar(x + (index - 0.5) * 0.32, values, 0.32, label=level.upper())
    axes[1].set_xticks(x, [f"Stage {stage}" for stage in stages])
    axes[1].set_ylim(0, 105)
    axes[1].set_ylabel("Recordings above median-score threshold (%)")
    axes[1].set_title("Recording-level flags (median of 3 windows)")
    axes[1].legend(title="Stage I recording quantile")
    axes[1].grid(axis="y", alpha=0.2)
    fig.suptitle("Reference-calibrated anomaly percentages; not fault labels")
    fig.tight_layout()
    fig.savefig(VIS_DIR / "anomalous_percentages_by_stage.png", dpi=170)
    plt.close(fig)


def recording_trend(records: pd.DataFrame, calibration: dict) -> None:
    evaluation = records.loc[
        records["stage_id"].ne("I") | records["reference_partition"].eq("stage_I_calibration_holdout")
    ].copy()
    evaluation["timestamp"] = pd.to_datetime(evaluation["timestamp"], errors="coerce")
    evaluation = evaluation.sort_values("timestamp")
    fig, ax = plt.subplots(figsize=(12, 6))
    for stage in ("I", "II", "III", "IV"):
        group = evaluation.loc[evaluation.stage_id == stage]
        ax.scatter(group.timestamp, group["recording_median_anomaly_score"], s=24,
                   color=COLORS[stage], label=f"Stage {stage}", alpha=0.85)
    for name, threshold in calibration["recording_median_thresholds"].items():
        ax.axhline(threshold, linestyle="--", linewidth=1, label=f"Reference recording {name}: {threshold:.4f}")
    ax.set_xlabel("Recording timestamp")
    ax.set_ylabel("Median anomaly score across 3 windows")
    ax.set_title("Recording-level anomaly trend\nStage I fit recordings omitted; later stages are unlabelled conditions")
    ax.legend(fontsize=8, ncol=2)
    ax.grid(alpha=0.2)
    fig.autofmt_xdate()
    fig.tight_layout()
    fig.savefig(VIS_DIR / "recording_anomaly_trend.png", dpi=170)
    plt.close(fig)


def pca_exploratory(scored: pd.DataFrame, feature_columns: list[str], train_ids: set[str]) -> None:
    # Signed-log compression is visualization-only and prevents a few extreme,
    # finite spike-derived values from flattening the rest of the projection.
    # Both scaler and PCA are fitted only on Stage I fit recordings.
    training = scored.loc[scored.recording_id.isin(train_ids), feature_columns].to_numpy(dtype=float)
    all_features = scored[feature_columns].to_numpy(dtype=float)
    training_log = np.sign(training) * np.log1p(np.abs(training))
    all_log = np.sign(all_features) * np.log1p(np.abs(all_features))
    scaler = StandardScaler().fit(training_log)
    training_scaled = scaler.transform(training_log)
    all_scaled = scaler.transform(all_log)
    pca = PCA(n_components=2, random_state=42).fit(training_scaled)
    coordinates = pca.transform(all_scaled)
    fig, ax = plt.subplots(figsize=(9, 7))
    for stage in ("I", "II", "III", "IV"):
        mask = scored.stage_id.to_numpy() == stage
        ax.scatter(coordinates[mask, 0], coordinates[mask, 1], s=18, alpha=0.55,
                   color=COLORS[stage], label=f"Stage {stage}")
    fit_mask = scored["reference_partition"].eq("stage_I_fit").to_numpy()
    holdout_mask = scored["reference_partition"].eq("stage_I_calibration_holdout").to_numpy()
    ax.scatter(coordinates[fit_mask, 0], coordinates[fit_mask, 1], facecolors="none", edgecolors="#111111",
               s=20, linewidths=0.5, label="Stage I fit windows")
    ax.scatter(coordinates[holdout_mask, 0], coordinates[holdout_mask, 1], marker="x", color="#111111",
               s=28, linewidths=0.8, label="Stage I calibration holdout")
    ax.set_xlabel(f"PC1 ({pca.explained_variance_ratio_[0] * 100:.1f}% of fit variance)")
    ax.set_ylabel(f"PC2 ({pca.explained_variance_ratio_[1] * 100:.1f}% of fit variance)")
    ax.set_title("Exploratory PCA (signed-log display transform)\nScaler and PCA fit on Stage I training recordings only")
    ax.legend(fontsize=8, ncol=2)
    ax.grid(alpha=0.2)
    fig.tight_layout()
    fig.savefig(VIS_DIR / "pca_exploratory.png", dpi=170)
    plt.close(fig)


def main() -> None:
    VIS_DIR.mkdir(parents=True, exist_ok=True)
    scored = pd.read_csv(SCORED_PATH)
    records = pd.read_csv(RECORD_PATH)
    feature_columns, calibration, train_ids = metadata_for_plot()
    score_distribution(scored, calibration)
    stage_score_comparison(scored)
    anomaly_percentages(scored, records)
    recording_trend(records, calibration)
    pca_exploratory(scored, feature_columns, train_ids)
    print(f"Created Phase 3 visualizations in {VIS_DIR}")


if __name__ == "__main__":
    main()
