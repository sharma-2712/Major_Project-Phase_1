# Phase 1C — Experimental Stage Mapping and Verification

## Purpose

This is a dataset verification report only. No model was trained, no features were changed, and no original files were modified. The existing inspection and label reports were read and cross-checked against the local archive and workbook.

## Executive finding

The 377 HDF5 recordings map cleanly to four **experimental stages** using their archive folder, filename timestamp, TSV summary row, and Excel `File`/`Date` values. There are no unmatched HDF5 files or workbook records. The research paper supplies stage-level context: Stage II is the first 5 V stress phase where the authors observed first signs of wear; Stage IV is a second 5 V stress phase to finish the accelerated wear experiment.

These are not 377 individually diagnosed health labels. Stage I is a reasonable **provisional reference cohort** because it is the initial 3 V warm-up before the first stress phase, but the dataset does not certify each sample as healthy. Stage III is post-stress and must not be reset to healthy just because voltage returned to 3 V. No source provides a per-record fault-onset time, severity grade, or confirmed-failure label for the dashboard states `Healthy`, `Degrading`, and `Fault Detected`.

## Experimental stages

The original paper describes one continuous experiment with four phases:

1. **Stage I — initial reference operation:** warm-up at 3 V, approximately 8,000 rpm.
2. **Stage II — first stress increase:** supply raised to 5 V, approximately 10,000 rpm; the paper says the first signs of wear appear in this phase.
3. **Stage III — return to original voltage:** supply reduced to 3 V for comparison with Stage I, after Stage II stress.
4. **Stage IV — further accelerated wear experiment:** supply raised again to 5 V to finish the stress test.

The paper’s conclusion attributes the accelerated experiment’s principal wear impact to the commutators. Its references to winding and brush wear are broader motor-health context; they do not describe separate labeled classes in these recordings. See Reñones and Galende (2020), [paper PDF, experiment and results](https://revistas.usal.es/cinco/index.php/2255-2863/es/article/download/ADCAIJ2020948394/25040/88389#page=7) and [conclusion](https://revistas.usal.es/cinco/index.php/2255-2863/es/article/download/ADCAIJ2020948394/25040/88389#page=11). The dataset’s own description is on the [Zenodo record](https://zenodo.org/records/4314249).

## Recording-to-stage mapping

The table gives the HDF5 counts, timestamp bounds present in the Excel and TSV rows, and the first/last HDF5 names in each folder. The folder is the stage key; the workbook and TSV times agree with the folder sequencing.

| Stage | Recording group / mapping rule | HDF5 recordings | Operating condition documented by the paper | Health interpretation supported by evidence | First → last HDF5 recording |
| --- | --- | ---: | --- | --- | --- |
| I | `01-Start 3V/` | 161 | Initial 3 V warm-up/reference period | Candidate reference cohort only; no per-record confirmed `Healthy` label | `MOTOR-DC_2020_12_02_17_25_04_Analogico.hdf5` → `MOTOR-DC_2020_12_02_17_36_48_Analogico.hdf5` |
| II | `02-Change 5V/` | 90 | First increase to 5 V; first signs of wear reported | Stage-level wear onset is documented; individual wear/fault status and severity are not | `MOTOR-DC_2020_12_02_17_36_52_Analogico.hdf5` → `MOTOR-DC_2020_12_02_17_43_24_Analogico.hdf5` |
| III | `03-Re_start 3V/` | 39 | Return to 3 V after the first stress phase, for comparison with Stage I | Post-stress comparison stage; not confirmed healthy and no individual diagnoses are supplied | `MOTOR-DC_2020_12_02_17_51_24_Analogico.hdf5` → `MOTOR-DC_2020_12_02_17_54_12_Analogico.hdf5` |
| IV | `04-Change 5V/` | 87 | Second increase to 5 V to finish the accelerated test | Further stress/wear progression is supported at experiment level; no per-record severity or confirmed failure label | `MOTOR-DC_2020_12_02_17_54_16_Analogico.hdf5` → `MOTOR-DC_2020_12_02_18_00_35_Analogico.hdf5` |
| **Total** |  | **377** |  |  |  |

The stage time ranges in the workbook (local date format, 2 December 2020) are:

| Stage | First Excel/TSV timestamp | Last Excel/TSV timestamp |
| --- | --- | --- |
| I | 17:25:03.604 | 17:36:47.621 |
| II | 17:36:52.021 | 17:43:24.024 |
| III | 17:51:24.428 | 17:54:12.034 |
| IV | 17:54:16.436 | 18:00:35.242 |

There is a recording gap between the end of Stage II and start of Stage III (about eight minutes). No files in that gap were found, and the gap does not create a stage-assignment conflict: the Stage III directory, filenames, TSV paths and dates agree. The within-stage timestamps are in ascending order.

## How individual file membership was verified

- The archive has 377 `.hdf5` members in the four stage folders, with folder counts 161, 90, 39 and 87.
- The workbook sheet `Hoja1` has 377 unique `File` rows. Removing the extension from each workbook filename matches exactly one HDF5 recording stem; all 377 matched, and none were unmatched.
- The four stage TSVs (`Test-01.tsv`/`Test-01-v2.tsv`, and `Test-02.tsv` through `Test-04.tsv`) have 161, 161, 90, 39 and 87 rows. Their `Path`, file stems and timestamps agree with their corresponding HDF5 folder and Excel records. `Test-01.tsv` and `Test-01-v2.tsv` are two summary layouts for the same 161 Stage I recordings; they do not add more recordings.
- The sixth file, `01-Start 3V/Test.tsv`, has six rows but only three unique filename stems (each appears twice). These are repeated summaries of three Stage I recordings, not six extra HDF5 recordings.
- A single `.dat2` member is present in the Stage IV folder. It has the same filename stem as `04-Change 5V/MOTOR-DC_2020_12_02_18_00_35_Analogico.hdf5`, so it does not introduce a new recording ID or ambiguous stage assignment. The HDF5 counterpart maps to Stage IV by folder, Excel and TSV.
- Every HDF5 recording was opened for metadata checks: each has `/open_DC_motor`, three channels in order `Vibration`, `Current`, `Voltage`, and `Frequency per channel = 51,200 Hz`. Sample counts vary from 102,400 to 104,958; there are 319 distinct lengths. The stage mapping is unaffected by variable sample count.

## Reference recordings

All **161 recordings in `01-Start 3V/`** are the strongest available initial reference cohort. They occur before the first recorded stress phase and align with the paper’s Stage I warm-up at 3 V. Use “Stage I reference candidate” in any derived manifest or analysis description. Do not silently rename this cohort to confirmed healthy: the paper and dataset do not assign a health ground-truth field to each Stage I recording.

The six-row `Test.tsv` should not be counted as six additional reference recordings. It repeats three Stage I file stems twice. The complete Stage I cohort is the 161 unique IDs in its folder / the two 161-row `Test-01` tables / Excel.

## Uncertain and conflicting evidence

### Individual health state

There are **no HDF5 recordings with a conflicting or ambiguous stage membership** after cross-checking folder, file stem, TSV and workbook. However, the health state is unknown at the individual-record level for all 377 recordings. This is the central labeling uncertainty, not a stage-mapping failure.

- Stage I is pre-stress reference operation but not an explicit certified-healthy label.
- Stage II is the phase where the paper reports first signs of wear, but it does not say exactly which recording first crossed a diagnostic threshold.
- Stage III is after Stage II stress. Its return to 3 V is an operating change, not evidence of recovery or a healthy state.
- Stage IV is a further stress phase associated with continued accelerated wear, but there is no per-record severity or failure confirmation.

### Metadata discrepancies to retain

- A representative HDF5 `Remark` attribute says that after warm-up voltage rises to **7 V**. The research paper, folder names, and recorded summary values describe the stress phases as **5 V**. This report maps phases using the paper and observed group/time evidence, but the voltage remark needs clarification from the dataset authors.
- The paper states a nominal five-second capture at 51,200 Hz. Local HDF5 sample counts are around 102k–105k samples per channel, or about two seconds at the embedded frequency. Sampling frequency and channel structure are consistent; nominal capture duration is not.

These discrepancies do not make the file-to-stage mapping uncertain, but they matter when interpreting stress intensity and time-series duration.

## Do the stages support the dashboard categories?

| Dashboard output | Evidence available in this dataset | Safe interpretation |
| --- | --- | --- |
| `Healthy` | Stage I is the initial reference period. No row-level healthy annotation exists. | Can only mean “similar to the provisional Stage I reference baseline” in an anomaly-monitoring demo. It cannot be presented as a ground-truth health diagnosis. |
| `Degrading` | Paper documents first wear signs in Stage II and continued stress/wear through later stages. | A stage/experiment interpretation is supportable, but individual recordings have no verified degradation label or onset threshold. |
| `Fault Detected` | Paper concludes accelerated commutator wear occurred. No failure time, inspection label per recording, or confirmed failed-vs-not-failed target is attached. | Not a confirmed per-record outcome. A detector alert can mean “anomalous relative to reference,” not validated fault detection, unless independently validated. |

The experiment progression motivates a health-monitoring demonstration, but does not supply labeled examples for all three dashboard states. A score threshold cannot manufacture the missing truth labels.

## Isolation Forest suitability

The data is **conditionally suitable for exploratory Isolation Forest baseline modeling**, not for validated three-state health classification. Isolation Forest does not require labeled fault classes, so the 161 Stage I recordings can be used as a provisional reference training cohort. The resulting anomaly scores can be examined on later stages as stress/deviation indicators. That setup has important limits: Stage I is not formally verified healthy, the 377 observations form one time-ordered experiment rather than independent motors/runs, and stage/voltage/time may drive detected anomalies. Training and evaluation must not treat stages II–IV as labeled ground-truth faults.

The model can reasonably support an output such as “within reference range” versus “deviation from reference” only after an explicit calibration and validation plan. Mapping that score into `Healthy`, `Degrading`, and `Fault Detected` would require operational definitions and independent validation; these categories are not supplied by F.A.I.R.

## Recommended next implementation step

Before fitting Isolation Forest, create a read-only recording manifest with one row per unique HDF5 stem and fields for `stage_id`, `archive_path`, `timestamp`, `workbook_row_present`, `tsv_source`, and `label_status`. Keep `stage_id` separate from any health label. Then resolve or document the 5 V / 7 V remark and five-second / roughly two-second duration discrepancies. Define the model’s reference features and anomaly-score calibration using Stage I as a provisional baseline, with later stages reserved for exploratory temporal review rather than ground-truth evaluation. Do not claim the three dashboard states as validated diagnoses without external labels or controlled validation data.

## Source references

1. Reñones, A. and Galende, M. (2020), *F.A.I.R. open dataset of brushed DC motor faults for testing of AI algorithms*, ADCAIJ 9(4), 83–94. [Paper PDF](https://revistas.usal.es/cinco/index.php/2255-2863/es/article/download/ADCAIJ2020948394/25040/88389), especially stages and results (pp. 88–89) and conclusions (p. 93).
2. [F.A.I.R. dataset description and downloads on Zenodo](https://zenodo.org/records/4314249).
