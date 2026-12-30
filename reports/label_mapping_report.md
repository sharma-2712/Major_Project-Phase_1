# F.A.I.R. dataset condition and label mapping

## Purpose and conclusion

This investigation checks whether the local F.A.I.R. files provide trustworthy targets for supervised motor-health classification. It does not preprocess data or train models.

The source paper confirms that the dataset is a **single accelerated commutator-wear experiment** with four successive operating phases. It describes the first 5 V phase as showing the first signs of wear and concludes that the accelerated test mainly wore the commutators. The dataset does **not** provide an adjudicated healthy/faulty label or fault-severity label for each of the 377 recordings. Folder names and timestamps can reliably map each file to an experiment phase, but they cannot support a verified per-record health class on their own.

## Evidence reviewed

- Local ZIP archive `dataset/raw/open_DC_motor.zip`: all six TSV summaries; HDF5 metadata from every recording; archive paths and filename stems.
- Local workbook `dataset/raw/open_DC_motor-processing data.xlsx`: every sheet and column.
- Reñones and Galende, “F.A.I.R. open dataset of brushed DC motor faults for testing of AI algorithms,” *ADCAIJ*, 9(4), 83–94 (2020), [paper PDF](https://revistas.usal.es/cinco/index.php/2255-2863/es/article/download/ADCAIJ2020948394/25040/88389) and [journal article record](https://revistas.usal.es/cinco/index.php/2255-2863/en/article/view/ADCAIJ2020948394).
- Dataset landing page and description, [Zenodo record 4314249](https://zenodo.org/records/4314249).

The paper says the experiment phases were: (I) 3 V warm-up at about 8,000 rpm; (II) increase to 5 V, with first signs of wear; (III) return to 3 V for comparison with phase I; and (IV) increase again to 5 V to finish the stress test. It later attributes the accelerated degradation mainly to commutator wear. It mentions commutator, winding, and brush wear as relevant general motor faults, but says future work would create conditions for wear/faults in other components such as windings. Therefore those general fault names are not three labeled classes in this archive. [Paper, experiment and conclusion](https://revistas.usal.es/cinco/index.php/2255-2863/es/article/download/ADCAIJ2020948394/25040/88389#page=7)

## Group-to-condition mapping

| Recording group | Number of recordings | Operating condition | Confirmed health/fault label, if available | Evidence supporting the label |
| --- | ---: | --- | --- | --- |
| `01-Start 3V` | 161 | Phase I: initial warm-up at 3 V, about 8,000 rpm. | **No per-record label.** Baseline / pre-stress phase is supported by the sequence; “healthy” is not explicitly assigned to every recording. | Folder and TSV `Path` say `01-Start 3V`. TSV timestamps run approximately 17:25–17:36. Paper phase I is 3 V warm-up before stress. |
| `02-Change 5V` | 90 | Phase II: supply increased to 5 V; first signs of wear; elevated stress. | **Group-level wear onset is confirmed by the paper.** No per-record wear severity or binary faulty label is supplied. | Folder and TSV `Path` say `02-Change 5V`; timestamps run approximately 17:36–17:43. Paper says phase II at 5 V shows first signs of wear. |
| `03-Re_start 3V` | 39 | Phase III: supply returned to 3 V for comparison against phase I, after the first 5 V stress phase. | **No per-record label.** This is a post-stress comparison phase, not confirmed healthy. | Folder and TSV `Path` say `03-Re_start 3V`; timestamps run approximately 17:51–17:54. Paper says phase III returns to 3 V for comparison with phase I. |
| `04-Change 5V` | 87 | Phase IV: second 5 V stress phase to finish the experiment. | **Group-level accelerated wear progression is supported.** No per-record wear severity or binary faulty label is supplied. | Folder and TSV `Path` say `04-Change 5V`; timestamps run approximately 17:54–18:00. Paper says phase IV increases to 5 V again to finalize the stress test and concludes the experiment accelerated commutator wear. |

The phase descriptions are confirmed at the **experiment/group level**. They must not be converted into record-level labels such as `healthy`, `faulty`, `commutator_fault`, or severity stages without additional ground-truth documentation. In particular, 3 V in phase III does not imply the motor returned to a healthy state: it follows the phase II stress, and the paper describes that phase as a comparison after the stress exposure.

## TSV inspection

All six TSV files were read from the ZIP without extraction. The four phase tables contain 161, 90, 39, and 87 rows respectively. `Test-01.tsv` and `Test-01-v2.tsv` each contain 161 rows for the phase I path, with alternate column ordering. `Test.tsv` has six rows and a nested `.../01-Start 3V/test` path. TSV headers contain feature columns and file/date/path information, not a health/fault target.

| TSV member | Rows × columns | Group/path indicated | Label column present? |
| --- | ---: | --- | --- |
| `01-Start 3V/Test-01-v2.tsv` | 161 × 52 | `01-Start 3V` | No |
| `01-Start 3V/Test-01.tsv` | 161 × 52 | `01-Start 3V` | No |
| `01-Start 3V/Test-02.tsv` | 90 × 52 | `02-Change 5V` | No |
| `01-Start 3V/Test-03.tsv` | 39 × 52 | `03-Re_start 3V` | No |
| `01-Start 3V/Test-04.tsv` | 87 × 52 | `04-Change 5V` | No |
| `01-Start 3V/Test.tsv` | 6 × 52 | nested `01-Start 3V/test` | No |

The tables have 52 columns, including `Path` and `speed_Ch`; the Excel workbook has 50 columns and does not include those two columns. There were no missing cells in the six TSV tables. The files are **feature summaries**, not separate fault annotation files.

## Workbook inspection

The workbook has one sheet, `Hoja1`, with 377 rows and 50 columns. Every row has a unique file name, and all 377 file-name stems match one HDF5 member in the archive. No column is a health/fault target. Its columns are:

| Column group | Columns |
| --- | --- |
| Identity and time | `File`, `Date` |
| Speed and measured operating values | `speed_rpm`, `speed_Hz`, `Current`, `Voltage`, `temp_mot`, `temp_amb` |
| Harmonic features | `1x` through `10x` for each of `Vibration`, `Current`, `Voltage` (30 columns) |
| Frequency-band features | `0-4k_Hz`, `4k-8k_Hz`, `8k-16kHz`, `16k-26kHz` for each of `Vibration`, `Current`, `Voltage` (12 columns) |

The Zenodo description gives physical units for the raw channels: vibration in g, current in A, voltage in volts, with the raw HDF5 acquisition rate of 51,200 Hz. The paper reports surface and ambient temperatures in °C. These measurement columns and derived features describe the signals; they do not indicate a supervised target label.

## HDF5 metadata and consistency

The embedded HDF5 datasets were opened for all 377 recordings, grouped as 161 / 90 / 39 / 87 across the four paths. Every file has the `/open_DC_motor` signal dataset and has the same three channel names in the same order: `Vibration`, `Current`, `Voltage`. Every file reports `Frequency per channel = 51200.0` Hz. No file failed to open during this metadata check.

Sample-array shapes are not identical: there are 319 distinct sample lengths, ranging from 102,400 to 104,958 rows, each with three channels. Thus the acquisition **frequency and signal structure are consistent**, while the number of samples per recording varies. The dataset’s landing description states 51,200 Hz; the paper describes a five-second capture, while local HDF5 sample counts at 51,200 Hz are about two seconds. That duration discrepancy should be clarified with the dataset maintainers before relying on the paper’s nominal capture duration.

The HDF5 files identify channel names, frequency, sample count and conversion constants, but their filenames identify timestamps rather than fault type. Across the 377 recordings, the combination of parent directory plus basename can be mapped reliably to one of the four experiment phases and to a matching workbook row. It cannot be mapped to a documented individual health diagnosis or severity label.

There is one metadata inconsistency to preserve: the representative HDF5 `Remark` attribute says the stress test rises to **7 V**, while the paper describes the two stress phases at **5 V**, the folder names say `5V`, and the recorded workbook/TSV voltage values for those phases are around 5 V. The operating-phase interpretation above follows the paper and observed summaries, but this conflicting remark should be checked with the dataset authors before treating the exact voltage plan as settled.

## What “Start”, “Change” and “Re_start” mean

- `Start` aligns with phase I: the initial 3 V warm-up before the first high-voltage stress phase.
- `Change 5V` occurs twice and aligns with phases II and IV: two separate increases to 5 V. It is not one unique fault category.
- `Re_start 3V` aligns with phase III: restart/return at 3 V after phase II for comparison with the initial phase. This is not a recovery-to-healthy label.

This interpretation is supported jointly by archive folder names, TSV `Path` values and timestamp order, and the paper’s four-phase description. The words in the folders are operating-condition shorthand, not class labels.

## Recommendation for the project

The current local files do **not** support supervised Random Forest health/fault classification with a trustworthy target. A Random Forest could classify the four experiment phases if phase labels were deliberately derived from folder membership, but that would answer “which test phase?” rather than “what motor fault/health state?” and would risk learning voltage, time or test-sequence effects.

An anomaly-detection approach is a better fit for an exploratory health-monitoring demonstration, using phase I as a provisional baseline and monitoring deviations in later recordings. This must be described as **baseline deviation / stress progression**, not validated fault diagnosis: the initial phase is not explicitly certified healthy, and the paper says wear has already begun during phase II. Better supervised classification would require verified per-record condition labels or additional controlled recordings with known healthy and fault states.

## Source references

1. Reñones, A. and Galende, M. (2020), *F.A.I.R. open dataset of brushed DC motor faults for testing of AI algorithms*, ADCAIJ 9(4), 83–94. [Paper PDF](https://revistas.usal.es/cinco/index.php/2255-2863/es/article/download/ADCAIJ2020948394/25040/88389), especially the experiment phases and results on pp. 88–89 and conclusion on p. 93.
2. [Zenodo dataset record 4314249](https://zenodo.org/records/4314249), including the dataset description and file listing.
