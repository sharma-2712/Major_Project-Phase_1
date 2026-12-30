"""Create Phase 2 signal, quality, feature and stage comparison plots."""

from __future__ import annotations

import zipfile
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("MPLCONFIGDIR", str(ROOT / "results" / "phase2" / ".mplconfig"))

import h5py
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

from preprocess import ARCHIVE_PATH, PROCESSED_DIR, STAGE_BY_FOLDER, list_hdf5_members


RESULT_DIR = ROOT / "results" / "phase2"
FEATURE_PATH = PROCESSED_DIR / "feature_dataset.csv"
QUALITY_PATH = PROCESSED_DIR / "recording_quality_summary.csv"
STAGE_ORDER = ["I", "II", "III", "IV"]
STAGE_TITLES = {"I": "Stage I", "II": "Stage II", "III": "Stage III", "IV": "Stage IV"}
FEATURES = [
    "vibration_mean", "vibration_standard_deviation", "vibration_rms", "vibration_minimum",
    "vibration_maximum", "vibration_peak_to_peak", "vibration_skewness", "vibration_kurtosis",
    "vibration_crest_factor", "vibration_dominant_frequency_hz", "vibration_spectral_energy", "vibration_spectral_centroid_hz",
    "current_mean", "current_standard_deviation", "current_rms", "current_minimum",
    "current_maximum", "current_peak_to_peak", "current_skewness", "current_kurtosis",
    "current_crest_factor", "current_dominant_frequency_hz", "current_spectral_energy", "current_spectral_centroid_hz",
    "voltage_mean", "voltage_standard_deviation", "voltage_rms", "voltage_minimum",
    "voltage_maximum", "voltage_peak_to_peak", "voltage_skewness", "voltage_kurtosis",
]


def plot_representative_signals() -> None:
    first_by_stage: dict[str, str] = {}
    with zipfile.ZipFile(ARCHIVE_PATH) as archive:
        members = list_hdf5_members(archive)
        for member in members:
            stage = STAGE_BY_FOLDER.get(member.split("/", 1)[0])
            if stage not in first_by_stage:
                first_by_stage[stage] = member

        fig, axes = plt.subplots(4, 3, figsize=(15, 11), sharex=True)
        for row, stage in enumerate(STAGE_ORDER):
            member = first_by_stage[stage]
            with archive.open(member) as stream, h5py.File(stream, "r") as hdf:
                signal = hdf["open_DC_motor"][...]
                fs = float(hdf["open_DC_motor"].attrs["Frequency per channel"])
            stride = max(1, int(np.ceil(signal.shape[0] / 5000)))
            time = np.arange(0, signal.shape[0], stride) / fs
            for col, name in enumerate(("Vibration (g)", "Current (A)", "Voltage (V)")):
                axes[row, col].plot(time, signal[::stride, col], linewidth=0.45, color="#235789")
                axes[row, col].set_title(f"{STAGE_TITLES[stage]} — {name}")
                axes[row, col].set_ylabel("Amplitude")
                if row == 3:
                    axes[row, col].set_xlabel("Time (s)")
                axes[row, col].grid(alpha=0.2)
                axes[row, col].text(0.99, 0.95, Path(member).name, transform=axes[row, col].transAxes,
                                    ha="right", va="top", fontsize=6, rotation=0)
        fig.suptitle("Representative raw signals by experimental stage (display downsampled only)", y=1.01)
        fig.tight_layout()
        fig.savefig(RESULT_DIR / "representative_signals_by_stage.png", dpi=160, bbox_inches="tight")
        plt.close(fig)


def plot_feature_distributions(frame: pd.DataFrame) -> None:
    fig, axes = plt.subplots(8, 4, figsize=(18, 25))
    palette = ["#386cb0", "#f0027f", "#7fc97f", "#fdc086"]
    for ax, feature in zip(axes.flat, FEATURES):
        data = [frame.loc[frame.stage_id == stage, feature].dropna().to_numpy() for stage in STAGE_ORDER]
        ax.boxplot(data, tick_labels=STAGE_ORDER, showfliers=False, patch_artist=True,
                   medianprops={"color": "black", "linewidth": 1},
                   boxprops={"linewidth": 0.8}, whiskerprops={"linewidth": 0.7}, capprops={"linewidth": 0.7})
        for patch, color in zip(ax.patches, palette):
            patch.set_facecolor(color)
            patch.set_alpha(0.7)
        ax.set_title(feature.replace("_", " "), fontsize=8)
        ax.grid(axis="y", alpha=0.2)
        ax.tick_params(labelsize=7)
    fig.suptitle("Window feature distributions by experimental stage", y=1.002, fontsize=14)
    fig.tight_layout()
    fig.savefig(RESULT_DIR / "feature_distributions_by_stage.png", dpi=160, bbox_inches="tight")
    plt.close(fig)


def plot_missing_summary(frame: pd.DataFrame, quality: pd.DataFrame) -> None:
    summary = pd.DataFrame({
        "feature": FEATURES,
        "missing_cells": [int(frame[feature].isna().sum()) for feature in FEATURES],
        "infinite_cells": [int(np.isinf(frame[feature].to_numpy(dtype=float)).sum()) for feature in FEATURES],
    })
    summary["missing_percent"] = summary["missing_cells"] / max(1, len(frame)) * 100
    summary.to_csv(PROCESSED_DIR / "feature_missing_value_summary.csv", index=False)

    fig, axes = plt.subplots(1, 2, figsize=(14, 5))
    positions = np.arange(len(FEATURES))
    axes[0].bar(positions, summary["missing_cells"], color="#386cb0", label="Missing")
    axes[0].bar(positions, summary["infinite_cells"], color="#f0027f", alpha=0.7, label="Infinite")
    axes[0].set_xticks(positions)
    axes[0].set_xticklabels([feature.replace("_", " ") for feature in FEATURES], rotation=90, fontsize=6)
    axes[0].set_ylabel("Count")
    axes[0].set_title("Feature table missing / non-finite values")
    axes[0].legend()
    axes[0].grid(axis="y", alpha=0.2)

    channel_fields = [f"{name}_{suffix}" for name in ("vibration", "current", "voltage")
                      for suffix in ("missing", "nan", "infinite")]
    totals = [int(pd.to_numeric(quality.get(field, pd.Series(dtype=float)), errors="coerce").fillna(0).sum())
              for field in channel_fields]
    axes[1].bar(np.arange(len(channel_fields)), totals, color="#7fc97f")
    axes[1].set_xticks(np.arange(len(channel_fields)))
    axes[1].set_xticklabels([name.replace("_", "\n") for name in channel_fields], fontsize=8)
    axes[1].set_ylabel("Sample count")
    axes[1].set_title("Raw recording quality counts")
    axes[1].grid(axis="y", alpha=0.2)
    fig.tight_layout()
    fig.savefig(RESULT_DIR / "missing_value_summary.png", dpi=160, bbox_inches="tight")
    plt.close(fig)


def plot_correlation(frame: pd.DataFrame) -> None:
    correlation = frame[FEATURES].corr(method="pearson")
    correlation.to_csv(PROCESSED_DIR / "feature_correlation_matrix.csv", index=True)
    fig, ax = plt.subplots(figsize=(16, 14))
    sns.heatmap(correlation, cmap="vlag", center=0, vmin=-1, vmax=1, square=True,
                xticklabels=[f.replace("_", " ") for f in FEATURES],
                yticklabels=[f.replace("_", " ") for f in FEATURES], ax=ax,
                cbar_kws={"label": "Pearson correlation"})
    ax.set_title("Feature correlation (window rows; metadata excluded)")
    ax.tick_params(axis="x", labelrotation=90, labelsize=6)
    ax.tick_params(axis="y", labelsize=6)
    fig.tight_layout()
    fig.savefig(RESULT_DIR / "feature_correlation_heatmap.png", dpi=160, bbox_inches="tight")
    plt.close(fig)


def plot_stage_comparison(frame: pd.DataFrame) -> None:
    selected = ["vibration_rms", "current_rms", "voltage_rms", "vibration_dominant_frequency_hz",
                "current_dominant_frequency_hz", "vibration_spectral_centroid_hz"]
    fig, axes = plt.subplots(2, 3, figsize=(14, 8))
    palette = ["#386cb0", "#f0027f", "#7fc97f", "#fdc086"]
    for ax, feature in zip(axes.flat, selected):
        data = [frame.loc[frame.stage_id == stage, feature].dropna().to_numpy() for stage in STAGE_ORDER]
        box = ax.boxplot(data, tick_labels=[STAGE_TITLES[s] for s in STAGE_ORDER], showfliers=False,
                         patch_artist=True, medianprops={"color": "black"})
        for patch, color in zip(box["boxes"], palette):
            patch.set_facecolor(color)
            patch.set_alpha(0.7)
        ax.set_title(feature.replace("_", " "))
        ax.tick_params(axis="x", labelrotation=20)
        ax.grid(axis="y", alpha=0.2)
    fig.suptitle("Selected feature comparison by experimental stage")
    fig.tight_layout()
    fig.savefig(RESULT_DIR / "stagewise_feature_comparison.png", dpi=160, bbox_inches="tight")
    plt.close(fig)


def main() -> None:
    RESULT_DIR.mkdir(parents=True, exist_ok=True)
    feature_frame = pd.read_csv(FEATURE_PATH)
    quality = pd.read_csv(QUALITY_PATH)
    plot_representative_signals()
    plot_feature_distributions(feature_frame)
    plot_missing_summary(feature_frame, quality)
    plot_correlation(feature_frame)
    plot_stage_comparison(feature_frame)
    print(f"Created Phase 2 visualizations in {RESULT_DIR}")


if __name__ == "__main__":
    main()
