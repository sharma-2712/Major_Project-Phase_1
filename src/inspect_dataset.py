"""Inspect the local F.A.I.R. brushed DC motor dataset without extracting it.

Run from any directory with the project environment:
    python src/inspect_dataset.py

The ZIP is opened in read-only mode. HDF5 members are inspected through the ZIP
stream, so no files are written under dataset/.
"""

from __future__ import annotations

import collections
import zipfile
from pathlib import Path
from typing import Any

import h5py
import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "dataset" / "raw"
WORKBOOK = RAW / "open_DC_motor-processing data.xlsx"
ARCHIVE = RAW / "open_DC_motor.zip"
REPORT = ROOT / "reports" / "dataset_inspection_report.md"


def clean(value: Any) -> str:
    """Convert HDF5 attributes to readable text, tolerating legacy encodings."""
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace").strip("\x00 ")
    if isinstance(value, np.ndarray):
        if value.ndim == 0:
            return clean(value.item())
        return ", ".join(clean(item) for item in value.tolist())
    if isinstance(value, (list, tuple)):
        return ", ".join(clean(item) for item in value)
    return str(value)


def md_table(headers: list[str], rows: list[list[Any]]) -> str:
    def cell(value: Any) -> str:
        return str(value).replace("|", "\\|").replace("\n", " ")

    return "\n".join(
        ["| " + " | ".join(headers) + " |", "| " + " | ".join(["---"] * len(headers)) + " |"]
        + ["| " + " | ".join(cell(value) for value in row) + " |" for row in rows]
    )


def inspect_hdf5(archive: zipfile.ZipFile, member: str, check_samples: bool = False) -> dict[str, Any]:
    """Read dataset structure/metadata directly from one ZIP member."""
    result: dict[str, Any] = {"member": member, "datasets": [], "attrs": {}}
    with archive.open(member) as stream:
        with h5py.File(stream, "r") as hdf:
            for key in hdf.attrs:
                try:
                    result["attrs"][key] = clean(hdf.attrs[key])
                except Exception as exc:  # metadata can use nonstandard legacy encodings
                    result["attrs"][key] = f"<unreadable: {type(exc).__name__}>"

            def visit(name: str, obj: Any) -> None:
                if not isinstance(obj, h5py.Dataset):
                    return
                attrs = {}
                for key in obj.attrs:
                    try:
                        attrs[key] = clean(obj.attrs[key])
                    except Exception as exc:
                        attrs[key] = f"<unreadable: {type(exc).__name__}>"
                result["datasets"].append(
                    {"path": name, "shape": obj.shape, "dtype": str(obj.dtype), "attrs": attrs}
                )
                if check_samples and np.issubdtype(obj.dtype, np.number):
                    # Read in row chunks to bound memory while checking every sample.
                    invalid = 0
                    if obj.ndim == 1:
                        chunks = (obj[i : i + 16_384] for i in range(0, obj.shape[0], 16_384))
                    else:
                        chunks = (obj[i : i + 16_384, ...] for i in range(0, obj.shape[0], 16_384))
                    for chunk in chunks:
                        invalid += int((~np.isfinite(chunk)).sum())
                    result["datasets"][-1]["nonfinite"] = invalid

            hdf.visititems(visit)
    return result


def main() -> None:
    if not WORKBOOK.is_file() or not ARCHIVE.is_file():
        raise FileNotFoundError(f"Expected raw inputs: {WORKBOOK} and {ARCHIVE}")

    workbook = pd.read_excel(WORKBOOK, sheet_name=None)
    sheet_name = next(iter(workbook))
    frame = workbook[sheet_name]
    # Treat truly empty strings as missing for the quality counts.
    frame = frame.replace(r"^\s*$", np.nan, regex=True)

    with zipfile.ZipFile(ARCHIVE, "r") as archive:
        entries = archive.infolist()
        files = [item for item in entries if not item.is_dir()]
        hdf_members = [item.filename for item in files if item.filename.lower().endswith((".h5", ".hdf5"))]
        dat2_members = [item.filename for item in files if item.filename.lower().endswith(".dat2")]
        tsv_members = [item.filename for item in files if item.filename.lower().endswith(".tsv")]
        other_members = [item.filename for item in files if not item.filename.lower().endswith((".h5", ".hdf5", ".dat2", ".xlsx", ".tsv"))]
        folder_counts = collections.Counter(member.split("/")[0] for member in hdf_members)

        tsv_rows = []
        for member in sorted(tsv_members):
            with archive.open(member) as stream:
                table = pd.read_csv(stream, sep="\t", encoding="latin1")
            groups = ", ".join(sorted(set(table["Path"].astype(str)))) if "Path" in table else "path column absent"
            tsv_rows.append([member, len(table), len(table.columns), groups])

        # One representative file per folder reveals condition-specific metadata.
        representatives = []
        for folder in sorted(folder_counts):
            member = next(path for path in hdf_members if path.startswith(folder + "/"))
            representatives.append(inspect_hdf5(archive, member))
        recording_checks = [inspect_hdf5(archive, member, check_samples=True) for member in hdf_members]

    file_col = next((column for column in frame.columns if str(column).strip().lower() == "file"), None)
    workbook_files = set(frame[file_col].dropna().astype(str)) if file_col is not None else set()
    archive_basenames = {Path(path).name for path in hdf_members}
    matched = workbook_files & archive_basenames
    only_workbook = sorted(workbook_files - archive_basenames)
    only_archive = sorted(archive_basenames - workbook_files)

    missing_by_column = frame.isna().sum()
    duplicate_rows = int(frame.duplicated().sum())
    duplicate_files = int(frame[file_col].duplicated().sum()) if file_col is not None else 0
    numeric = frame.select_dtypes(include=[np.number])
    nonfinite = {str(col): int((~np.isfinite(numeric[col].to_numpy(dtype=float))).sum()) for col in numeric}
    nonfinite = {key: value for key, value in nonfinite.items() if value}

    signal_rows = []
    base = representatives[0] if representatives else None
    if base:
        for dataset in base["datasets"]:
            attrs = dataset["attrs"]
            signal_rows.append(
                [dataset["path"], " × ".join(map(str, dataset["shape"])), dataset["dtype"],
                 attrs.get("Channels", "not stated"), attrs.get("Frequency per channel", "not stated"),
                 attrs.get("Conversion constants", "not stated"), attrs.get("timestamp", "not stated")]
            )

    feature_rows = []
    for column in frame.columns:
        series = frame[column]
        if pd.api.types.is_numeric_dtype(series):
            present = series.dropna()
            summary = "—" if present.empty else f"min {present.min():.6g}; max {present.max():.6g}"
            feature_rows.append([column, "numeric", summary, int(series.isna().sum())])
        else:
            feature_rows.append([column, "text/date", "unit not specified in header", int(series.isna().sum())])

    folder_rows = [[folder, count, "Condition/group name from archive path; meaning not expanded by this script"] for folder, count in sorted(folder_counts.items())]
    rep_rows = []
    for item in representatives:
        dataset_details = "; ".join(f"{d['path']} {d['shape']}" for d in item["datasets"])
        rep_rows.append([item["member"], dataset_details or "No datasets found"])

    lines = [
        "# Dataset inspection report",
        "",
        "## Scope and method",
        "",
        "This report was generated by `src/inspect_dataset.py` from the files already in `dataset/raw/`. The ZIP was opened read-only; HDF5 recordings were inspected through ZIP streams and were not extracted. No input data was edited and no model was trained.",
        "",
        "## Files found in `dataset/raw/`",
        "",
        md_table(["File", "Format", "Size (bytes)"], [[p.name, p.suffix.lower().lstrip("."), p.stat().st_size] for p in sorted(RAW.iterdir()) if p.is_file()]),
        "",
        "## ZIP contents and recording groups",
        "",
        f"The ZIP contains **{len(files)} files** and **{len(entries) - len(files)} directory entries**. It has **{len(hdf_members)} HDF5 recordings**, **{len(dat2_members)} `.dat2` file(s)**, **{len(tsv_members)} TSV summary tables**, and the workbook `open_DC_motor-processing data.xlsx`.",
        "",
        "| Archive folder | HDF5 recordings | What the name tells us |\n| --- | ---: | --- |",
        *[f"| {a} | {b} | {c} |" for a, b, c in folder_rows],
        "",
        "Folder names are preserved as the dataset’s available condition/group labels. They include `Start`, `Change`, and `Re_start`, along with voltage text. These are operating-condition names, not explicit healthy/faulty labels or named fault types. One HDF5 member has a matching `.dat2` file in `04-Change 5V`; the archive also contains TSV summary tables, detailed below.",
        "",
        "### TSV summary tables inside the ZIP",
        "",
        md_table(["Member", "Rows", "Columns", "Path values"], tsv_rows),
        "",
        f"There are {len(other_members)} other archive files whose format is not identified by the extension-based inspection: {', '.join(other_members) if other_members else 'none'}.",
        "",
        "### Representative HDF5 structure (one file per folder)",
        "",
        md_table(["Example member", "Dataset path and shape"], rep_rows),
        "",
        "Each representative file exposes a top-level `/open_DC_motor` numeric dataset with three columns. In the first recording, metadata names channels as Vibration, Current, and Voltage and gives a frequency per channel of 51,200 Hz. That recording contains 102,413 samples per channel, about 2.00 seconds. Some older HDF5 attributes use an encoding that is not valid UTF-8, so the script decodes text defensively rather than failing.",
        "",
        "### First recording HDF5 dataset and channel metadata",
        "",
        md_table(["Dataset", "Shape", "Type", "Channels", "Frequency per channel", "Conversion constants", "Timestamp metadata"], signal_rows),
        "",
        "The dataset has 102,413 samples and three channels in the representative file. Metadata also describes the capture as an open DC motor stress test, starting at 3 V and rising after warm-up to 7 V. The workbook/embedded channel metadata do not clearly state physical units for all signal columns; units should not be guessed. Metadata attributes are reported verbatim; `not stated` means the attribute was absent.",
        "",
        "## Processed Excel workbook",
        "",
        f"Workbook: `{WORKBOOK.name}`; sheet: `{sheet_name}`; **{len(frame)} rows × {len(frame.columns)} columns** (one header row is already interpreted by pandas). The workbook has **{len(matched)} filenames** matching HDF5 basenames in the ZIP.",
        "",
        "The columns cover filename/date; speed (`speed_rpm`, `speed_Hz`); current, voltage and temperatures; 1× to 10× harmonic features for vibration/current/voltage; and four frequency-band features for each of those three signal types. Headers do not consistently state units. `speed_rpm` indicates rpm and `speed_Hz` indicates hertz; temperature/current/voltage units are not specified in the column names and should not be assumed from the motor’s rated values.",
        "",
        md_table(["Column", "Stored type", "Observed numeric range / note", "Missing cells"], feature_rows),
        "",
        "## Filename and label checks",
        "",
        f"- Workbook filename rows: {len(workbook_files)} unique names; ZIP HDF5 basenames: {len(archive_basenames)} unique names; matched names: {len(matched)}.",
        f"- Workbook filenames absent from ZIP: {len(only_workbook)}. ZIP HDF5 basenames absent from workbook: {len(only_archive)}.",
        f"- Duplicate workbook rows: {duplicate_rows}; duplicate filename values: {duplicate_files}.",
        "- There is no separate label/target column in the workbook. The file column records source filenames, whose parent folder can be used as a group label if the dataset documentation confirms the interpretation.",
        "",
        "## Data quality findings",
        "",
        f"- Missing workbook cells: **{int(frame.isna().sum().sum())}** across {len(frame) * len(frame.columns)} cells. Per-column counts are shown above.",
        f"- Numeric non-finite values in Excel (NaN/infinity): {nonfinite if nonfinite else 'none detected'}; missing Excel cells are reported separately above.",
        f"- Raw HDF5 sample arrays scanned: {len(recording_checks)} recordings. Non-finite sample values found: {sum(ds.get('nonfinite', 0) for rec in recording_checks for ds in rec['datasets'])}.",
        f"- HDF5 shapes observed: {len({tuple(ds['shape']) for rec in recording_checks for ds in rec['datasets']})} distinct shape(s); {min(ds['shape'][0] for rec in recording_checks for ds in rec['datasets'])} to {max(ds['shape'][0] for rec in recording_checks for ds in rec['datasets'])} samples per recording.",
        f"- Exact duplicate workbook rows: {duplicate_rows}.",
        "- Every HDF5 recording was opened and every numeric sample was scanned for NaN or infinity. The archive itself was not extracted; a full ZIP CRC pass was not run.",
        "- The HDF5 representative signals are arrays rather than tables with named columns. Channel names, physical units, and sampling rates must come from the embedded metadata; they should not be inferred from workbook feature labels.",
        "",
        "## Project fit and next step",
        "",
        "The processed workbook is a compact feature table suitable for later supervised learning only after the group-to-health/fault label mapping is verified from the dataset documentation. The raw ZIP preserves time-series recordings, mostly in HDF5, and is available for later signal-level work. This inspection does not train a classifier or preprocess any data.",
        "",
        "Before preprocessing, confirm the meaning of the archive folders and which group(s) are healthy versus faulty. Do not treat the motor in the project description as the dataset’s recorded motor without checking dataset metadata: the workbook shows values around 3 V and roughly 8,000 rpm in its first rows, while the project motor is rated 2.4 V.",
    ]

    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {REPORT}")
    print(f"Workbook: {len(frame)} rows, {len(frame.columns)} columns; ZIP HDF5 recordings: {len(hdf_members)}")


if __name__ == "__main__":
    main()
