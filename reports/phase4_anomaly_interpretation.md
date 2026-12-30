# Phase 4 — Anomaly Interpretation and Health-Status Logic

## Scope

This phase audited the saved Phase 3 Isolation Forest and interpreted its existing outputs. The model was not retrained, and no original recordings or feature files were changed. The results describe deviation from a provisional Stage I reference distribution. They do not assign physical health or fault labels.

## Model and score audit

The saved artifact is a scikit-learn `IsolationForest` with 1,000 estimators, 23 input features, `contamination="auto"`, and `offset_=-0.5` (scikit-learn 1.10.0). Phase 3 calculated scores with `IsolationForest.score_samples(X)` and defined `anomaly_score = -score_samples(X)`. Therefore, **larger anomaly scores indicate more abnormal behaviour relative to the fitted Stage I reference**. The library's `predict()`/offset cutoff is not the basis of the dashboard warning percentages.

The saved model was applied to the saved feature rows as an audit. Its `score_samples` values reproduce the stored Phase 3 scores within 1e-12, and negating them reproduces the stored anomaly scores. The model SHA-256 is `7bdcdb9de8065bf87e9ad508b49e9a85dd2ce7f450941e5467ab33eae04f1862`.

The Stage I fit partition contains 128 recordings / 384 windows. Its separate calibration holdout has 33 recordings / 99 windows. The fit recordings were excluded from the Stage I evaluation summaries in this report; Stages II–IV were scored after fitting and were not used to fit the model.

## Thresholds and aggregation

The Phase 3 window thresholds were empirical quantiles of the 99 calibration-holdout window scores:

| Window threshold | Score | Holdout windows above | Interpretation |
| --- | ---: | ---: | --- |
| q95 | 0.527897 | 5/99 (5.05%) | Upper-tail reference marker |
| q97.5 | 0.545429 | 3/99 (3.03%) | More extreme reference marker |
| q99 | 0.566877 | 1/99 (1.01%) | Very sparse reference tail marker |

For a recording-level interpretation, this analysis first takes the median of that recording's three window anomaly scores, then calculates quantiles over the 33 Stage I holdout recording medians:

| Recording-median threshold | Score | Holdout recordings above | Interpretation |
| --- | ---: | ---: | --- |
| q95 | 0.510701 | 2/33 (6.06%) | Candidate deviation boundary |
| q97.5 | 0.543748 | 1/33 (3.03%) | Candidate severe boundary |
| q99 | 0.546053 | 1/33 (3.03%) | Upper-tail marker; not a distinct calibrated tier |

These are empirical reference quantiles, not validated operating limits. With only 33 independent calibration recordings, upper-tail resolution is coarse. In particular, recording q97.5 and q99 are only about 0.0023 apart and both flag one holdout recording. They should not be presented as reliably separated severity boundaries.

All 377 recordings have three ordered one-second windows with 50% overlap (0.5-second hop). The three scores within a recording are correlated measurements of overlapping signal, not three independent motor experiments. Recording median is the principal summary used here. Consecutive-window persistence is supplemental: a run of three means all three overlapping windows were flagged, spanning approximately two seconds of unique signal, not three independent confirmations. The re-aggregation of recording medians matches the Phase 3 recording summary exactly (maximum difference 0).

## Recording-level stage results

The Stage I row below is the 33-recording calibration holdout only (not all 161 Stage I recordings). Later-stage rows include all recordings in those stages. “Window exceedance mean” is the average percentage of a recording's three windows exceeding each **window-level** cutoff. Consecutive counts use ordered windows within each recording.

| Stage / evaluated subset | Recordings | Median recording score | Mean window exceedance q95 / q97.5 / q99 | Any window q95 / q97.5 / q99 | 2+ consecutive q95 / q97.5 / q99 | All 3 q95 / q97.5 / q99 | Candidate recording warning counts: normal-like / deviation / severe |
| --- | ---: | ---: | --- | --- | --- | --- | --- |
| I / holdout | 33 | 0.446139 | 5.05% / 3.03% / 1.01% | 3 / 2 / 1 | 2 / 1 / 0 | 0 / 0 / 0 | 31 / 1 / 1 |
| II | 90 | 0.690522 | 100% / 100% / 100% | 90 / 90 / 90 | 90 / 90 / 90 | 90 / 90 / 90 | 0 / 0 / 90 |
| III | 39 | 0.612361 | 100% / 100% / 98.29% | 39 / 39 / 39 | 39 / 39 / 39 | 39 / 39 / 37 | 0 / 0 / 39 |
| IV | 87 | 0.699065 | 100% / 100% / 100% | 87 / 87 / 87 | 87 / 87 / 87 | 87 / 87 / 87 | 0 / 0 / 87 |

Median window scores were 0.447982 for the Stage I holdout, 0.690713 for Stage II, 0.609966 for Stage III, and 0.698672 for Stage IV. The recording-level medians show the same ordering. Stage III is lower than II and IV but remains shifted above the Stage I holdout. This supports a distribution-change interpretation, not a physical fault diagnosis.

## Provisional warning logic

A simple recording-level display mapping is exported in `recording_interpretation.csv`:

- **Normal-like behaviour:** recording median score at or below the Stage I holdout recording q95 (0.510701).
- **Deviation warning:** above q95 and at or below recording q97.5 (0.543748).
- **Severe anomaly warning:** above recording q97.5.

These names describe score position only. They must not be translated automatically to **Healthy**, **Degrading**, or **Fault Detected**. “Normal-like” means similar to this provisional reference under this model and feature set; it does not certify health. The q99 recording marker is retained as an additional tail indicator, not used to create a fourth or supposedly more reliable status. Given the small calibration cohort and tightly spaced q97.5/q99, dashboard users should see the numeric score, threshold and persistence context alongside any warning.

For a live stream, use a rolling, recording-grouped window policy and require persistent evidence before changing a displayed warning. This dataset only supplies three overlapping windows per recording, so it cannot validate a production debounce duration or alarm escalation rule.

## Experimental-stage comparison and confounders

The Phase 1C operating-condition summaries show substantial changes alongside the stages:

| Stage | Median voltage (V) | Median current (A) | Median RPM | Median motor temperature (°C) |
| --- | ---: | ---: | ---: | ---: |
| I | 2.959 | 1.597 | 7,888.854 | 35.526 |
| II | 4.875 | 2.648 | 9,685.546 | 58.971 |
| III | 3.000 | 1.641 | 7,929.311 | 38.304 |
| IV | 4.833 | 2.574 | 9,802.933 | 57.624 |

Stage II combines the documented stress increase and first reported wear signs with higher voltage, current, RPM and temperature. Stage IV is also a higher-voltage, higher-speed, hotter condition during further accelerated wear. The feature set includes voltage/current statistics and vibration/current spectral features, so changed operating conditions can move the scores directly or through their effect on motor signals. The near-Stage-I voltage and RPM in Stage III, alongside its still-elevated score distribution, are compatible with a post-stress change; Stage III is not thereby a healthy recovery, and the scores do not establish wear as the cause.

The experiment is sequential and does not provide matched repeated runs that independently vary wear and operating conditions. Thus the strong Stage II–IV score shifts cannot be separated into effects of voltage, RPM, temperature and wear progression using these results alone. Stage names are experimental stages, not confirmed fault classes.

## Dashboard recommendations

1. Keep **Normal-like behaviour**, **Deviation warning**, and **Severe anomaly warning** explicitly provisional and reference-relative. Do not show “Healthy” or “Fault Detected” as a model-confirmed result.
2. Aggregate by recording (or a clearly defined live time block) before presenting an event status. Show the median anomaly score and its Stage I reference threshold.
3. Show the fraction of windows over q95/q97.5/q99 and the longest consecutive flagged run as supporting context. Label overlapping windows and avoid counting them as independent confirmations.
4. Display operating conditions, especially voltage and RPM, with the score so a user can recognize a changed operating regime.
5. Preserve stage/recording metadata for traceability, but never pass these metadata columns into the model.
6. Treat any warning as a prompt for review or additional measurement, not as a diagnosis.

## Limitations and next validation

- There are no confirmed per-record healthy/fault labels. Precision, recall, accuracy, fault onset and diagnostic validity cannot be estimated.
- Stage I is a provisional reference cohort, not certified healthy data.
- The Stage I calibration set has 33 recording groups from one time-ordered experiment; quantile tails are imprecise and may not generalize to another motor or run.
- Three overlapped windows per recording limit persistence analysis and make window-level percentages look more certain than the number of independent recordings warrants.
- Operating condition and experimental progression are confounded; score changes cannot be attributed uniquely to wear.
- No arbitrary finite spikes were removed in this phase; results inherit Phase 2 feature quality and Phase 3 modelling choices.

Before mapping warnings to health categories, collect independent repeated runs with documented health assessments, including baseline and known degraded/fault conditions at matched voltage, RPM and temperature. Validate thresholds on recording-grouped or run-held-out data, and measure warning persistence and false-alarm behaviour in a representative live stream.

## Reproducibility and files

The analysis can be regenerated from the project root with:

```powershell
.\.venv\Scripts\python.exe src\interpret_anomalies.py
```

The script audits the saved artifact and scores, then writes only Phase 4 outputs; it does not call model fitting or write to `models/`.

Created for Phase 4:

- `src/interpret_anomalies.py`
- `results/phase4/model_score_audit.json`
- `results/phase4/recording_interpretation.csv`
- `results/phase4/stage_warning_summary.csv`
- `results/phase4/warning_thresholds.csv`
- `results/phase4/visualizations/recording_median_score_by_stage.png`
- `results/phase4/visualizations/window_anomaly_persistence.png`
- `results/phase4/visualizations/provisional_warning_level_counts.png`
- `results/phase4/visualizations/recording_score_trend.png`
- `reports/phase4_anomaly_interpretation.md`
