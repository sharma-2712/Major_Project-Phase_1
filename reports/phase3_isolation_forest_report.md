# Phase 3 — Isolation Forest Reference Model

## Scope and result

An unsupervised Isolation Forest was fitted using only a recording-grouped training subset of Stage I. Stage II, III and IV were scored after fitting and were not used for feature selection correlations, fitting, parameter choice or threshold calibration. No health labels were created. The model identifies deviations from the Stage I reference distribution; it does not prove a physical fault.

## Phase 2 input audit

The input files were inspected before fitting:

- `recording_manifest.csv`: 377 unique recording IDs, stages I–IV, expected 161 / 90 / 39 / 87 recordings, all sampling at 51,200 Hz.
- `feature_dataset.csv`: 1,131 rows, exactly three windows per recording, 32 numeric signal-feature columns plus nine metadata columns.
- `recording_quality_summary.csv`: all recordings marked `ok`; no missing, NaN, infinite, constant-channel or unreadable-recording issues.
- `feature_missing_value_summary.csv`: no missing or infinite feature values.
- `feature_correlation_matrix.csv`: reviewed with the Phase I training-only correlation analysis below.

No `recording_id`, filename/path, timestamp, window index, stage ID or label-status value was used as a model feature.

## Feature preparation

The 32 numeric Phase 2 feature columns were discovered from the CSV after separating its actual metadata columns. Selected features were checked for missing and infinite values: none were present. A 1.5-IQR screening on the Stage I training windows found values outside the univariate fences in 19 of the 23 final input features. These finite outliers were retained; there was no clipping or automatic spike removal.

Nine columns were excluded from the model input:

| Excluded column(s) | Count | Reason |
| --- | ---: | --- |
| `*_peak_to_peak` (all three channels) | 3 | Exactly `maximum - minimum`; the extrema remain available. |
| `*_rms` (all three channels) | 3 | Algebraically determined by mean and population standard deviation. |
| `vibration_spectral_energy`, `current_spectral_energy` | 2 | With the Phase 2 Parseval normalization, these equal variance of the demeaned window; standard deviation remains available. |
| `current_maximum` | 1 | Pearson correlation with `current_crest_factor` was 0.9995 in Stage I training windows. Crest factor and current minimum were retained. |

This left **23 model features**. The remaining pair with absolute Pearson correlation at least 0.90 in Stage I training was voltage standard deviation versus voltage kurtosis (r = −0.906); both were kept because they describe signal amplitude variation and distribution shape, respectively. Other feature inputs are listed in `models/feature_columns.json`.

No scaling or imputation was used for Isolation Forest. Its random tree splits are not based on Euclidean distance; preserving feature values also avoids transforming the finite spikes. The separate PCA plot is visualization only and uses its own Stage I-training-fitted scaler.

## Stage I grouped split and reproducibility

`GroupShuffleSplit` used `recording_id` as the group, `test_size=0.20`, and `random_state=42`:

| Partition | Stage I recordings | Windows | Use |
| --- | ---: | ---: | --- |
| Fit | 128 | 384 | Model fitting and training-only correlation analysis |
| Calibration holdout | 33 | 99 | Tree-count stability comparison and reference-score calibration |

All three overlapping windows for any recording stayed in one partition. The exact IDs are saved in `results/phase3/reference_group_split.csv`. This is a random recording-group holdout from one time-ordered experiment, so nearby timestamps can appear on both sides; it is not an independent-run or future-time validation.

Model settings: scikit-learn `IsolationForest`, `max_samples="auto"`, `max_features=1.0`, `bootstrap=False`, `random_state=42`, `n_jobs=-1`. The final model uses `contamination="auto"`; its default `predict()` cutoff is not used for the reported anomaly percentages. The saved model is fit on the 384 Stage I training windows from 128 recording IDs only.

## Tree-count stability and contamination investigation

Tree counts were compared on the same 99 held-out Stage I windows. Score rank stability is Spearman correlation against the 2,000-tree candidate. The chosen minimum target was 0.995.

| Trees | Holdout median anomaly score | Holdout 95th percentile | Rank correlation vs. 2,000 trees | Mean absolute score difference vs. 2,000 |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 0.446242 | 0.512758 | 0.918503 | 0.007944 |
| 250 | 0.446334 | 0.523609 | 0.973865 | 0.005114 |
| 500 | 0.445036 | 0.521581 | 0.984280 | 0.003451 |
| 1,000 | 0.447982 | 0.527897 | 0.995213 | 0.001837 |
| 2,000 | 0.445576 | 0.528226 | 1.000000 | 0.000000 |

The 1,000-tree model was selected as the smallest tested candidate to meet the stated stability target. This is a score-stability choice, not a supervised accuracy result.

The library contamination setting changes its internal `predict()` offset. With the same fit groups and seed, candidate settings yielded:

| Contamination setting | Fit windows predicted as outliers | Held-out Stage I windows predicted as outliers |
| --- | ---: | ---: |
| `auto` | 11.20% | 8.08% |
| 0.01 | 1.04% | 4.04% |
| 0.025 | 2.60% | 5.05% |
| 0.05 | 5.21% | 6.06% |

These are the effect of alternative unsupervised offsets, not fault rates. No contamination setting has fault-label evidence behind it. Therefore the final outputs use explicit score thresholds calibrated from held-out Stage I scores rather than treating `predict()` as a health diagnosis.

## Reference-calibrated thresholds

The model score is defined as `anomaly_score = -score_samples`; a larger value means a more anomalous point under this fitted forest. Reference cutoffs were calculated only from the grouped Stage I holdout:

| Window-score reference quantile | Threshold | Held-out Stage I windows above threshold |
| ---: | ---: | ---: |
| 95th percentile | 0.527897 | 5 / 99 (5.05%) |
| 97.5th percentile | 0.545429 | 3 / 99 (3.03%) |
| 99th percentile | 0.566877 | 1 / 99 (1.01%) |

As a second, group-aware view, window scores were summarized by the **median of three windows per recording**, then reference thresholds were calculated from the 33 held-out recording medians:

| Recording-median quantile | Threshold | Held-out Stage I recordings above threshold |
| ---: | ---: | ---: |
| 90th percentile | 0.482680 | 4 / 33 (12.12%) |
| 95th percentile | 0.510701 | 2 / 33 (6.06%) |

Quantile values are empirical reference-tail operating points, not verified health/fault boundaries. The holdout contains only 33 independent recording groups; percentile resolution and overlap among its three windows limit precision. Results are shown at multiple cutoffs rather than presenting one cutoff as a validated truth.

## Stage score comparison

All 1,131 windows were scored. Stage I fit windows are retained in `scored_windows.csv` as in-sample scores, but excluded from the comparison below. Stage I comparison metrics use its 33 calibration-holdout recordings (99 windows); later stages use all their recordings. Percentages are score-threshold exceedances, not fault labels.

| Stage | Windows in stage | Windows evaluated | Median window score | Anomalous windows at q95 | At q97.5 | At q99 | Median recording-median score | Recordings above recording-median q95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| I (holdout only) | 483 | 99 | 0.447982 | 5.05% (5/99) | 3.03% (3/99) | 1.01% (1/99) | 0.446139 | 6.06% (2/33) |
| II | 270 | 270 | 0.690713 | 100% (270/270) | 100% | 100% | 0.690522 | 100% (90/90) |
| III | 117 | 117 | 0.609966 | 100% (117/117) | 100% | 98.29% (115/117) | 0.612361 | 100% (39/39) |
| IV | 261 | 261 | 0.698672 | 100% (261/261) | 100% | 100% | 0.699065 | 100% (87/87) |

The score distributions show a clear shift from held-out Stage I reference windows. Stage II and IV have the largest median anomaly scores, with Stage IV slightly above Stage II. Stage III scores are below II and IV, but remain above the Stage I holdout and all its recording medians exceed the recording-level q95 reference cutoff. This is consistent with a post-stress distribution change, but it is not proof that those records are faulty.

## Operating-condition influence and interpretation

Stage voltage and speed changed alongside the experiment stage. Median workbook measurements are:

| Stage | Median voltage (V) | Median current (A) | Median speed (rpm) | Median motor temperature (°C) |
| --- | ---: | ---: | ---: | ---: |
| I | 2.959 | 1.597 | 7,888.854 | 35.526 |
| II | 4.875 | 2.648 | 9,685.546 | 58.971 |
| III | 3.000 | 1.641 | 7,929.311 | 38.304 |
| IV | 4.833 | 2.574 | 9,802.933 | 57.624 |

The model features include voltage/current statistics and vibration/current spectral features, so a voltage and speed change can move anomaly scores even without a known fault. Stage II and IV are both high-voltage/high-speed operation; their 100% exceedance is not separable here from those operating-condition shifts. Stage III returns to near Stage I voltage and speed but has higher anomaly scores, which may be consistent with a post-stress change; elapsed time, temperature, wear progression, and other signal changes remain confounded. The source is one sequential run, not repeated controlled experiments at matched operating conditions.

Therefore, the observed score shift supports using the model as an exploratory **deviation-from-Stage-I reference** indicator. It does not confirm commutator damage per recording, set a fault onset, or validate the dashboard outputs `Healthy`, `Degrading`, and `Fault Detected`.

## Visualizations

Saved in `results/phase3/visualizations/`:

- `anomaly_score_distribution.png` — score histograms; Stage I fit windows are omitted from the reference comparison.
- `stagewise_anomaly_score_comparison.png` — score comparison by stage, with Stage I holdout only.
- `anomalous_percentages_by_stage.png` — window flags at three reference quantiles and recording-median flags at two recording quantiles.
- `recording_anomaly_trend.png` — median score per recording over time; Stage I fit recordings omitted.
- `pca_exploratory.png` — two-dimensional exploratory PCA. The signed-log transform is visualization-only; scaler and PCA were fit on Stage I training recordings only. Large separations/outliers are not class boundaries.

## Saved model and outputs

- `models/isolation_forest.joblib` — 1,000-tree Stage I-only training model, `contamination="auto"`.
- `models/feature_columns.json` — selected 23 inputs, excluded columns/reasons, and metadata exclusions.
- `models/anomaly_calibration.json` — grouped split IDs and reference-derived thresholds.
- `results/phase3/scored_windows.csv` — all 1,131 window rows, selected features, metadata, scores and cutoff flags.
- `results/phase3/recording_anomaly_summary.csv` — 377 recording-level median/mean/max scores and aggregation flags.
- `results/phase3/stage_comparison.csv` — counts, score summaries and anomaly percentages by stage.
- `results/phase3/estimator_stability.csv` — tree-count comparison.
- `results/phase3/contamination_sensitivity.csv` — internal offset sensitivity.
- `results/phase3/calibration_thresholds.csv` — held-out reference quantiles and exceedance rates.
- `results/phase3/reference_group_split.csv` — Stage I recording-level fit/calibration membership.
- `results/phase3/stage_I_training_high_correlations.csv` — training-only high-correlation decisions.

## Limitations and next step

- There are no confirmed per-record health/fault labels, so accuracy, recall, precision or physical fault-detection performance cannot be measured.
- Stage I is only a provisional reference and contains finite outliers; it is not certified healthy.
- One grouped random split from one time-ordered motor experiment does not establish performance on other motors, runs or future deployments.
- Windows overlap and are not independent. Threshold calibration is held out by recording and recording summaries aggregate the three windows, but the calibration has only 33 held-out recording groups.
- Voltage, speed and temperature covary with stage and can explain some score movement. These results cannot isolate physical degradation from operating-condition changes.
- Stage labels describe experiment phases, not fault classes. A threshold exceedance must be called an anomaly/deviation, not a confirmed fault.

Next, inspect Stage I records with high anomaly scores and finite spikes, and review the Phase 1C voltage/duration metadata discrepancies. Before dashboard mapping, define output semantics and validate thresholds with independent healthy and degraded/faulted runs at controlled operating conditions. Do not train the dashboard categories as labels from these stage IDs.

## Reproducibility

Run the saved pipeline from the project root with the existing environment:

```powershell
.\.venv\Scripts\python.exe src\train_isolation_forest.py
.\.venv\Scripts\python.exe src\visualize_phase3.py
```

Split seed and model seed are both 42. Training, feature selection correlation and tree-count checks use only Stage I fit recording groups; the holdout is Stage I-only and group-separated. Stages II–IV are only scored after fitting. Reported values were produced with scikit-learn 1.10.0.
