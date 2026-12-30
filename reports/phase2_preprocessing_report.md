# Phase 2 — Data Preprocessing and Feature Extraction

## Scope

All 377 HDF5 recordings were read from the original ZIP using read-only streams. The ZIP and workbook were not modified. The work produced a recording manifest, per-recording quality summary, fixed-window feature table and visualizations. No Isolation Forest or other model was trained, and no health or fault labels were created.

## Recording manifest and stage metadata

`dataset/processed/recording_manifest.csv` contains one row per unique HDF5 recording and these requested fields: `recording_id`, `file_path`, `stage_id`, `timestamp`, `sample_count`, `sampling_frequency`, and `label_status`.

- Stage counts: I = 161, II = 90, III = 39, IV = 87 (377 total).
- All 377 IDs match a workbook `File` row. Timestamps come from the workbook; archive member path is retained in `file_path`.
- All recordings report a 51,200 Hz sampling frequency.
- `stage_id` records only the experimental stage. `label_status` explicitly says health is unknown; Stage I is described as a provisional reference candidate. No `Healthy`, `Degrading`, or `Fault Detected` target column was created.

## Signal loading and quality checks

Each HDF5 `/open_DC_motor` dataset was loaded with the channel order `Vibration`, `Current`, `Voltage`. Every recording opened successfully and had the expected three-channel structure. Sample counts range from 102,400 to 104,958 (319 distinct lengths).

| Check | Result |
| --- | ---: |
| HDF5 recordings scanned | 377 |
| Invalid/corrupt/unreadable recordings | 0 |
| NaN samples | 0 |
| Infinite samples | 0 |
| Constant whole-recording channels | 0 |
| Feature rows with missing or infinite feature values | 0 |
| Duplicate recording IDs in HDF5 manifest | 0 |

Per-channel counts and raw minima/maxima are preserved in `dataset/processed/recording_quality_summary.csv`. Some representative traces show occasional narrow spikes or transients, particularly in current/voltage and later-stage vibration. They are finite samples, so they were retained rather than filtered or clipped. This report does not determine whether each transient is a physical event or a sensor/acquisition artifact; this remains a review item before any operational thresholds are set.

## Preprocessing and windowing decisions

- **Sampling frequency:** retained at each file’s embedded 51,200 Hz rate; there was no resampling.
- **Filtering:** no high-pass, low-pass, band-pass or notch filter was applied. No cutoff or interference frequency was established, and filtering could remove motor degradation information. Spectral features remove the per-window mean only for frequency analysis so the DC component does not dominate the spectral measures; the original mean remains a separate feature.
- **Window size:** 1.0 second = 51,200 samples.
- **Overlap:** 50% = 25,600-sample hop.
- **Partial tails:** only complete windows are used, so every row has the same window size. Every recording yielded three windows. Between 0 and 2,558 final samples (0 to about 0.05 seconds) per recording were outside those complete windows; 410,959 tail samples total were not turned into windows. No recording was excluded because of this short remainder.
- **Visualization downsampling:** representative signal plots reduce points for display only. Feature extraction uses every sample in each full-resolution window.

This setting gives consistent windows and 1 Hz FFT-bin spacing for the one-second windows. No original signal values were changed or saved back to the source data.

## Extracted features

`dataset/processed/feature_dataset.csv` has **1,131 rows** (3 windows × 377 recordings) and **32 numeric signal features per window**. The row also carries `recording_id`, `file_path`, `stage_id`, `timestamp`, `label_status`, `window_index`, start/end sample indices, and window start time. These columns are metadata and must not be passed to the Isolation Forest as model inputs.

For each of Vibration, Current and Voltage, features are mean, population standard deviation, RMS, minimum, maximum, peak-to-peak, skewness and Fisher excess kurtosis. For Vibration and Current, additional features are crest factor, dominant frequency, spectral energy and spectral centroid.

Frequency feature definitions:

- **Dominant frequency:** frequency bin with the largest one-sided FFT power after removing the window mean; DC is excluded.
- **Spectral energy:** sum of the normalized one-sided spectrum power, equivalent to mean-square power of the demeaned window (Parseval normalization).
- **Spectral centroid:** power-weighted mean frequency, excluding DC.
- **Crest factor:** maximum absolute sample divided by the channel RMS.

Skewness and kurtosis use bias-corrected sample estimates; kurtosis is Fisher excess kurtosis (normal reference value 0). If a future constant window occurs, its skewness and kurtosis are set to 0 and its zero-energy spectral measures are set to 0. No constant full-recording channels were observed in this run.

| Stage | Recordings | Windows | Health interpretation |
| --- | ---: | ---: | --- |
| I | 161 | 483 | Provisional reference cohort only; not certified healthy |
| II | 90 | 270 | First stress phase; paper reports initial wear signs, not per-window labels |
| III | 39 | 117 | Post-stress return to 3 V; not automatically healthy |
| IV | 87 | 261 | Further stress phase; no per-window severity/failure labels |

## Visualizations and summaries

Plots are saved under `results/phase2/`:

- `representative_signals_by_stage.png`: vibration, current and voltage for one representative recording from each stage. The plot is downsampled for display only.
- `feature_distributions_by_stage.png`: box-plot distributions of all 32 features by stage.
- `missing_value_summary.png`: feature-table missing/infinite counts and raw sample missing/NaN/infinite counts.
- `feature_correlation_heatmap.png`: Pearson correlations among the 32 numeric features; metadata is excluded.
- `stagewise_feature_comparison.png`: selected vibration/current/voltage RMS and frequency feature comparisons by stage.

Additional numeric summaries are `dataset/processed/feature_missing_value_summary.csv` and `dataset/processed/feature_correlation_matrix.csv`. Stage-wise plots compare experimental conditions only. They are not evidence of ground-truth health classes.

## Leakage controls

The exported feature dataset intentionally retains recording and stage information for traceability. It does not create a split or fit a model. For later evaluation, all windows from one `recording_id` must stay in the same partition; do not randomly split window rows. `recording_id`, `file_path`, `timestamp`, `window_index`, sample offsets, `stage_id` and `label_status` are metadata, not signal input features. Any later scaling/threshold calibration must be fit only on the training recordings.

## Exclusions and remaining issues

- **Recordings excluded:** 0. All 377 were read and represented in the manifest, quality summary and feature output.
- **Windows excluded as incomplete tails:** none as recordings; the short final remainder after three complete windows was not made into a partial window.
- **Invalid samples/signals:** none found (no NaN, infinity, constant whole-recording channel or corrupt/unreadable HDF5 file).
- **Remaining issue:** finite transient spikes remain in signals and features. Review their physical plausibility before setting anomaly thresholds. The earlier Phase 1C report also records the HDF5 remark versus paper/summary voltage discrepancy and the nominal five-second versus roughly two-second capture-length discrepancy; these still need clarification.
- **Health ground truth:** still absent. Isolation Forest can later be explored using Stage I as a provisional reference, but anomaly scores must not be presented as validated three-state health labels without independent definitions and validation.

## Recommended next step

Review the retained transients and the Phase 1C voltage/duration metadata discrepancies. Then define a recording-grouped evaluation plan and explicit dashboard rules for converting an anomaly score into “within reference range” or a deviation alert. Keep experimental stage IDs separate from those operational outputs. This phase intentionally stops before model fitting.
