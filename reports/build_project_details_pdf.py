from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, KeepTogether, Flowable, HRFlowable,
)
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.lib.colors import HexColor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'reports' / 'ai_based_dc_motor_health_monitoring_project_guide.pdf'
NAVY = HexColor('#0B1420')
INK = HexColor('#182638')
MUTED = HexColor('#566579')
CYAN = HexColor('#087D8E')
PALE = HexColor('#EAF5F6')
LINE = HexColor('#D8E1E8')
GREEN = HexColor('#18794E')
AMBER = HexColor('#9A6200')
RED = HexColor('#B42332')

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='CoverTitleX', parent=styles['Title'], fontName='Helvetica-Bold', fontSize=28, leading=34, textColor=colors.white, alignment=TA_LEFT, spaceAfter=14))
styles.add(ParagraphStyle(name='CoverSubX', parent=styles['Normal'], fontName='Helvetica', fontSize=12, leading=18, textColor=HexColor('#D9E8F2'), alignment=TA_LEFT))
styles.add(ParagraphStyle(name='H1X', parent=styles['Heading1'], fontName='Helvetica-Bold', fontSize=20, leading=25, textColor=INK, spaceBefore=2, spaceAfter=11, keepWithNext=True))
styles.add(ParagraphStyle(name='H2X', parent=styles['Heading2'], fontName='Helvetica-Bold', fontSize=12, leading=16, textColor=CYAN, spaceBefore=10, spaceAfter=5, keepWithNext=True))
styles.add(ParagraphStyle(name='BodyX', parent=styles['BodyText'], fontName='Helvetica', fontSize=9.2, leading=13.2, textColor=INK, spaceAfter=6))
styles.add(ParagraphStyle(name='SmallX', parent=styles['BodyText'], fontName='Helvetica', fontSize=7.5, leading=10.2, textColor=MUTED, spaceAfter=3))
styles.add(ParagraphStyle(name='TableX', parent=styles['BodyText'], fontName='Helvetica', fontSize=7.5, leading=9.6, textColor=INK))
styles.add(ParagraphStyle(name='TableHeadX', parent=styles['BodyText'], fontName='Helvetica-Bold', fontSize=7.5, leading=9.5, textColor=colors.white))
styles.add(ParagraphStyle(name='CalloutX', parent=styles['BodyText'], fontName='Helvetica-Bold', fontSize=9, leading=13, textColor=INK))
styles.add(ParagraphStyle(name='CodeX', parent=styles['Code'], fontName='Courier', fontSize=7.6, leading=10, textColor=INK, leftIndent=8, rightIndent=8, backColor=HexColor('#F1F5F8'), borderPadding=6, spaceBefore=3, spaceAfter=7))
styles.add(ParagraphStyle(name='BulletX', parent=styles['BodyText'], fontName='Helvetica', fontSize=9, leading=12.5, leftIndent=14, firstLineIndent=-8, bulletIndent=1, textColor=INK, spaceAfter=4))

def P(text, style='BodyX'):
    return Paragraph(text, styles[style])

def bullet(text):
    return Paragraph('&bull;&nbsp; ' + text, styles['BulletX'])

def table(rows, widths, header=True, font=7.5, padd=5):
    converted = []
    for ri, row in enumerate(rows):
        converted.append([cell if isinstance(cell, Flowable) else P(str(cell), 'TableHeadX' if header and ri == 0 else 'TableX') for cell in row])
    t = Table(converted, colWidths=widths, repeatRows=1 if header else 0, hAlign='LEFT')
    commands = [
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), padd),
        ('RIGHTPADDING', (0, 0), (-1, -1), padd),
        ('TOPPADDING', (0, 0), (-1, -1), padd),
        ('BOTTOMPADDING', (0, 0), (-1, -1), padd),
        ('LINEBELOW', (0, 0), (-1, -1), 0.35, LINE),
        ('BACKGROUND', (0, 0), (-1, 0), NAVY if header else colors.white),
    ]
    if header:
        for i in range(1, len(rows)):
            commands.append(('BACKGROUND', (0, i), (-1, i), HexColor('#F7FAFC') if i % 2 else colors.white))
    t.setStyle(TableStyle(commands))
    return t

class Workflow(Flowable):
    def __init__(self, width):
        super().__init__()
        self.width = width
        self.height = 93
    def draw(self):
        labels = [
            ('F.A.I.R.\nHDF5', '377 recordings'),
            ('Phase 2\nfeatures', '1,131 windows'),
            ('Isolation\nForest', 'Stage I fit'),
            ('Express +\nAtlas', 'saved scores'),
            ('React\nDashboard', 'dataset view'),
        ]
        gap = 18
        bw = (self.width - gap * 4) / 5
        y = 26
        for i, (title, sub) in enumerate(labels):
            x = i * (bw + gap)
            self.canv.setFillColor(PALE if i < 4 else HexColor('#E9F0FB'))
            self.canv.setStrokeColor(HexColor('#9CCFD5'))
            self.canv.roundRect(x, y, bw, 52, 6, fill=1, stroke=1)
            self.canv.setFillColor(INK)
            self.canv.setFont('Helvetica-Bold', 8.5)
            for j, line in enumerate(title.split('\n')):
                self.canv.drawCentredString(x + bw / 2, y + 34 - j * 10, line)
            self.canv.setFillColor(MUTED)
            self.canv.setFont('Helvetica', 6.8)
            self.canv.drawCentredString(x + bw / 2, y + 7, sub)
            if i < len(labels) - 1:
                ax = x + bw + 3
                self.canv.setStrokeColor(CYAN)
                self.canv.setLineWidth(1.2)
                self.canv.line(ax, y + 26, ax + gap - 7, y + 26)
                self.canv.line(ax + gap - 11, y + 30, ax + gap - 7, y + 26)
                self.canv.line(ax + gap - 11, y + 22, ax + gap - 7, y + 26)

def page_chrome(canvas, doc):
    canvas.saveState()
    w, h = letter
    if doc.page > 1:
        canvas.setFillColor(NAVY)
        canvas.rect(0, h - 0.37 * inch, w, 0.37 * inch, fill=1, stroke=0)
        canvas.setFillColor(colors.white)
        canvas.setFont('Helvetica-Bold', 8)
        canvas.drawString(0.58 * inch, h - 0.24 * inch, 'MOTOR HEALTH MONITORING  /  PROJECT GUIDE')
    canvas.setStrokeColor(LINE)
    canvas.line(0.58 * inch, 0.48 * inch, w - 0.58 * inch, 0.48 * inch)
    canvas.setFillColor(MUTED)
    canvas.setFont('Helvetica', 7.5)
    canvas.drawString(0.58 * inch, 0.30 * inch, 'Project methodology and implementation status')
    canvas.drawRightString(w - 0.58 * inch, 0.30 * inch, f'{doc.page}')
    canvas.restoreState()

doc = BaseDocTemplate(str(OUTPUT), pagesize=letter, rightMargin=0.58*inch, leftMargin=0.58*inch, topMargin=0.58*inch, bottomMargin=0.65*inch, title='AI-Based DC Motor Health Monitoring and Fault Detection System', author='Project documentation')
frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id='normal', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
doc.addPageTemplates([PageTemplate(id='main', frames=frame, onPage=page_chrome)])
story = []

# Page 1 - cover and decision snapshot.
cover = Table([[P('AI-Based DC Motor<br/>Health Monitoring and<br/>Fault Detection System', 'CoverTitleX')], [P('Project overview, machine-learning stack, complete methodology, hardware integration, and current limitations', 'CoverSubX')]], colWidths=[7.1*inch])
cover.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,-1), NAVY), ('BOX', (0,0), (-1,-1), 0, NAVY),
    ('LEFTPADDING', (0,0), (-1,-1), 25), ('RIGHTPADDING', (0,0), (-1,-1), 25),
    ('TOPPADDING', (0,0), (-1,0), 34), ('BOTTOMPADDING', (0,0), (-1,0), 5),
    ('TOPPADDING', (0,1), (-1,1), 4), ('BOTTOMPADDING', (0,1), (-1,1), 30),
]))
story += [Spacer(1, 0.62*inch), cover, Spacer(1, 0.25*inch), P('Project snapshot', 'H1X')]
snapshot = [
    ['Item', 'Current project fact'],
    ['Motor', 'Electronic Spices FF180-2386 brushed permanent-magnet DC motor; nominal 2.4 V, 8,300 RPM, 0.16 A.'],
    ['Dataset', 'F.A.I.R. Open Dataset of Brushed DC Motor Faults: 377 HDF5 recordings, 3 channels, 51,200 Hz.'],
    ['Primary dataset model', 'scikit-learn IsolationForest; 1,000 trees; 23 selected features; fit only on Stage I reference recordings.'],
    ['Dashboard', 'React/Vite application with dataset anomaly analysis and USB hardware telemetry views.'],
    ['Core interpretation', 'The existing model reports deviation from a provisional dataset reference. It is not a verified diagnosis of the physical motor.'],
]
story += [table(snapshot, [1.25*inch, 5.85*inch]), Spacer(1, 10), P('<b>Important state distinction.</b> The dataset Isolation Forest is trained on vibration, current, and voltage features extracted from 51.2 kHz F.A.I.R. recordings. The ESP32 stream contains low-rate ADXL345 vibration summaries, ACS712 current estimates, and DHT11 ambient readings. These are not equivalent model inputs. A separate hardware reference workflow is present in the code but is not calibrated; it must not be presented as a finished motor-health classifier.', 'BodyX'), PageBreak()]

# Page 2 - system architecture and stack.
story += [P('System architecture and technology stack', 'H1X'), P('The application is a local three-service system. The ESP32 communicates over USB serial; the React browser talks to Express; Express persists hardware readings in MongoDB Atlas and proxies model requests to FastAPI.', 'BodyX'), Workflow(doc.width), Spacer(1, 7)]
stack = [
    ['Layer', 'Technology', 'Responsibility'],
    ['Frontend', 'React, Vite, Tailwind CSS, React Router, Axios, Chart.js, react-chartjs-2, Lucide React', 'Dashboard routes; request/loading/error states; recording review; hardware live values and history charts.'],
    ['Backend API', 'Node.js, Express, Mongoose, dotenv, cors, helmet, morgan, serialport', 'REST API, input validation, COM5 ingestion, idempotent storage, Atlas status, model proxy.'],
    ['ML service', 'Python, FastAPI, Uvicorn, NumPy, pandas/scientific pipeline, scikit-learn, joblib', 'Load the saved Isolation Forest, provide model metadata/prediction API, preserve exact Phase 2 feature extraction.'],
    ['Database', 'MongoDB Atlas via Mongoose', 'Recording analysis/history collections plus isolated hardware_sensor_readings collection.'],
    ['Hardware', 'ESP32 Dev Module; ACS712-05B; ADXL345; DHT11', 'JSON telemetry through USB at 115200 baud; no Wi-Fi or motor-control path.'],
]
story += [table(stack, [0.85*inch, 2.25*inch, 4.0*inch]), P('Local service endpoints', 'H2X'), table([
    ['Service', 'Address', 'Key route'],
    ['Vite / React', '127.0.0.1:5173', 'Dashboard routes, including /monitoring and /anomalies'],
    ['Express', '127.0.0.1:5000', '/api/health, /api/hardware/*, /api/model/info'],
    ['FastAPI', '127.0.0.1:8000', '/health, /model/info, /predict, /predict/recording'],
], [1.15*inch, 1.65*inch, 4.3*inch]), P('Data path', 'H2X'), P('F.A.I.R. files -> Phase 2 features -> Stage I-only Isolation Forest -> FastAPI -> Express -> React dataset anomaly page. Separately: ESP32 JSON -> serialport reader -> validation -> MongoDB Atlas -> hardware APIs -> React Motor Monitoring page. The two paths must not be conflated.', 'BodyX'), PageBreak()]

# Page 3 - dataset.
story += [P('Dataset and experimental conditions', 'H1X'), P('The source is the F.A.I.R. Open Dataset of Brushed DC Motor Faults (Zenodo record 4314249). Local inspection mapped each HDF5 recording to one of four experiment folders and cross-checked workbook/TSV metadata.', 'BodyX')]
stage_rows = [
    ['Stage', 'Recordings', 'Documented operating context', 'Health label meaning'],
    ['I', '161', 'Initial reference operation at about 3 V / 8,000 RPM.', 'Candidate baseline only. Not certified healthy per recording.'],
    ['II', '90', 'First stress phase, about 5 V / 10,000 RPM; research reports first signs of wear.', 'Stage-level context only; no per-record onset or severity labels.'],
    ['III', '39', 'Return to about 3 V after stress for comparison.', 'Post-stress; not automatically healthy or recovered.'],
    ['IV', '87', 'Further 5 V accelerated stress phase.', 'Continued experimental wear context, not a confirmed fault label per file.'],
    ['Total', '377', 'One sequential experimental progression.', 'No confirmed per-record Healthy / Degrading / Fault label.'],
]
story += [table(stage_rows, [0.55*inch, 0.65*inch, 3.0*inch, 2.9*inch]), P('Signals and quality', 'H2X')]
story += [bullet('<b>Channel order:</b> Vibration, Current, Voltage. Each recording reports 51,200 samples/second.'), bullet('<b>Lengths:</b> 102,400 to 104,958 samples per channel; 319 distinct lengths. The dataset paper describes nominal five-second acquisitions, while local arrays are around two seconds at the embedded sample rate. This discrepancy remains documented.'), bullet('<b>Quality:</b> all 377 recordings opened; expected three-channel structure; no invalid/corrupt files, NaN/Inf samples, or constant full-recording channels detected.'), bullet('<b>Metadata:</b> stage folders, six TSV summary tables, and Excel workbook were cross-checked. Start, Change, and Re_start denote operating experiment phases, not health classes.'), bullet('<b>Known discrepancy:</b> one HDF5 remark says 7 V while folder names, research description, and summary data indicate 5 V stress phases; interpret with caution.')]
story += [P('Original evidence sources', 'H2X'), P('Reñones and Galende (2020), “F.A.I.R. open dataset of brushed DC motor faults for testing of AI algorithms,” ADCAIJ 9(4), 83-94. Dataset record: https://zenodo.org/records/4314249. Paper PDF: https://revistas.usal.es/cinco/index.php/2255-2863/es/article/download/ADCAIJ2020948394/25040/88389', 'SmallX'), PageBreak()]

# Page 4 - signal pipeline.
story += [P('Signal processing and feature methodology', 'H1X'), P('Phase 2 preserves the original dataset and uses a consistent, reproducible window pipeline. Original HDF5 and ZIP content are read-only; no filtered or rewritten originals are produced.', 'BodyX')]
pipeline = [
    ['Step', 'Method'],
    ['1. Read', 'Read Vibration, Current, and Voltage arrays from each HDF5 recording with embedded sampling frequency. Keep recording_id and stage_id as metadata.'],
    ['2. Quality check', 'Check shape, missing/NaN/Inf, constant channels, sample count, and file readability. No recording was excluded.'],
    ['3. Filter/resample', 'No filtering and no resampling. No cutoff was justified, and filtering could remove meaningful transients.'],
    ['4. Window', '1.0 s windows = 51,200 samples; 50% overlap = 25,600 sample hop. Only complete windows are used. Each recording produced 3 windows.'],
    ['5. Features', '32 candidate numeric features per window. Per-channel mean, standard deviation, RMS, minimum, maximum, peak-to-peak, skewness, and kurtosis. Vibration/current also use crest factor, dominant frequency, spectral energy, and spectral centroid.'],
    ['6. Frequency details', 'One-sided FFT on demeaned vibration/current for dominant frequency and centroid; dominant frequency excludes DC. One-second window provides 1 Hz FFT-bin spacing.'],
    ['7. Export', '1,131 feature rows (377 x 3) in dataset/processed/feature_dataset.csv, with metadata columns retained outside model inputs.'],
]
story += [table(pipeline, [1.05*inch, 6.05*inch]), P('Leakage prevention', 'H2X'), P('Any window split is grouped by recording_id. All windows from one recording stay together. Recording IDs, filenames, timestamps, experimental stage, labels/status, and window indices are never model input features. Finite transient spikes were retained rather than silently clipped.', 'BodyX'), P('The selected 23 features are stored in models/feature_columns.json. Redundant features were removed where algebraically derived (RMS/peak-to-peak/spectral energy) or strongly redundant in Stage I training (current maximum vs crest factor). The saved model expects exact names and order.', 'BodyX'), PageBreak()]

# Page 5 - ML method/results.
story += [P('Isolation Forest model and calibration', 'H1X'), P('The primary dataset model is scikit-learn IsolationForest. It is unsupervised: it learns a distribution of Stage I feature vectors and scores unusual points. It does not learn verified “healthy” and “faulty” classes.', 'BodyX')]
ml = [
    ['Item', 'Project setting'],
    ['Fit cohort', '128 Stage I recordings / 384 windows. Stage II, III, and IV were excluded from model fitting.'],
    ['Calibration holdout', '33 separate Stage I recordings / 99 windows, grouped by recording. Used for score stability and thresholds.'],
    ['Estimator', '1,000 trees; reproducible random_state; contamination="auto". Tree-count stability was investigated.'],
    ['Score', 'anomaly_score = -IsolationForest.score_samples(X). Higher score means more anomalous relative to fit data.'],
    ['Features', '23 fixed signal features from vibration, current, and voltage; exact order verified at inference.'],
    ['Aggregation', 'For a recording, take the median of its three overlapping one-second window anomaly scores.'],
]
story += [table(ml, [1.3*inch, 5.8*inch]), P('Reference-relative thresholds', 'H2X'), table([
    ['Recording-median quantile', 'Score', 'How it is used'],
    ['q95', '0.510701', 'Candidate boundary for deviation from Stage I reference.'],
    ['q97.5', '0.543748', 'Candidate severe-deviation boundary.'],
    ['q99', '0.546053', 'Upper-tail reference marker; not a separately validated state.'],
], [1.65*inch, 1.0*inch, 4.45*inch]), P('Stage comparison in the saved Phase 3/4 analysis', 'H2X'), P('Median window scores: Stage I holdout 0.447982, Stage II 0.690713, Stage III 0.609966, Stage IV 0.698672. All evaluated Stage II-IV recording medians exceeded q95 in that analysis. Voltage, speed, temperature, and experiment progression change together, so this pattern is a distribution shift, not proof of physical fault.', 'BodyX'), P('Warning semantics are “Normal-like behaviour,” “Deviation warning,” and “Severe anomaly warning.” These describe score bands, not validated Healthy / Degrading / Fault Detected diagnoses. Stage I itself has no certified healthy label.', 'CalloutX'), PageBreak()]

# Page 6 - hardware.
story += [P('Hardware sensing and live telemetry', 'H1X'), P('The physical sensing stack reports measurements for display and future validation. It is separate from the F.A.I.R. model pipeline.', 'BodyX'), table([
    ['Sensor', 'Connection / method', 'Interpretation and limitation'],
    ['ACS712-05B', '5 V supply; output divider R1=36 kΩ, R2=4.7 kΩ; divider junction to ESP32 GPIO34; common ground. Firmware preserves zero calibration: 2,000 startup samples, runtime median and averaging.', 'Current in amperes is displayed. Accuracy remains unverified against a known current reference; do not use it as validated model input.'],
    ['ADXL345', 'I2C SDA GPIO21, SCL GPIO22, 3.3 V; address 0x53; DEVID 0xE5; full-resolution ±2 g; 100 Hz acquisition.', 'X/Y/Z and magnitude in g. Vibration RMS and peak-to-peak are computed from 100-sample windows. Calibration/mounting limits remain. 100 Hz cannot resolve an 8,300 RPM (about 138 Hz) fundamental.'],
    ['DHT11', 'DATA GPIO4; 3.3 V; sampled on the approximately 2 s output cadence.', 'Ambient temperature in °C and relative humidity. Not motor casing or winding temperature.'],
], [1.0*inch, 2.65*inch, 3.45*inch]), P('USB and storage path', 'H2X'), P('The ESP32 emits newline-delimited JSON at 115200 baud over USB. Node SerialPort reads configured COM5, buffers partial lines, parses JSON, validates fields and preserves nulls. Mongoose writes to an isolated hardware_sensor_readings collection in MongoDB Atlas. Deduplication identity is device_id + boot_id + timestamp_ms; a boot ID is required to distinguish millisecond uptime resets.', 'BodyX'), P('Observed integration evidence', 'H2X'), P('User-reported Phase 6C verification: 26 real records received and persisted, with zero malformed/rejected and successful Atlas ping. A later observed Atlas history contained 2,848 records and showed an actual timestamp reset from 6,577,453 ms to 3,453 ms while server receipt time advanced. Records at that point were legacy format without boot_id. The source now adds a random 64-bit boot_id; firmware must be uploaded for reboot-aware deduplication.', 'BodyX'), P('Do not infer motor health from vibration/current/ambient readings alone. Sensor output needs a repeatable reference and independent known-state validation.', 'CalloutX'), PageBreak()]

# Page 7 - application, workflow and model compatibility.
story += [P('Application behavior and model boundaries', 'H1X'), P('React pages include Dashboard, Motor Monitoring, Anomaly Detection, Signal Analysis, Historical Reports, Model Information, and Settings. Axios calls Express APIs. The hardware panel polls status/latest/history about every two seconds using completion-based polling to avoid overlapping request batches.', 'BodyX')]
story += [table([
    ['API group', 'Representative endpoints', 'Purpose'],
    ['System', 'GET /api/health', 'Express, database, and ML service status.'],
    ['Hardware', 'GET /api/hardware/status; GET /api/hardware/latest; GET /api/hardware/history', 'Serial counters/connection, latest persisted JSON, and paginated history.'],
    ['Dataset model', 'GET /api/model/info; POST /api/analyze', 'Expose saved metadata and analyze an explicit F.A.I.R. recording through FastAPI.'],
    ['Separate hardware reference', 'GET /api/hardware/anomaly/model-info; GET /api/hardware/anomaly/latest', 'Report availability or score the latest vibration summaries only after a dedicated reference is calibrated.'],
], [1.2*inch, 2.65*inch, 3.25*inch]), P('Why the live motor may not show a meaningful anomaly result', 'H2X'), bullet('The trained F.A.I.R. model requires 23 time-series features, including vibration/current spectral statistics and voltage distribution features. ESP32 telemetry contains low-rate summaries and does not include a voltage channel or raw high-rate waveforms.'), bullet('ADXL345 runs at 100 Hz, unlike the dataset acquisition at 51,200 Hz. Its RMS/peak-to-peak values have different measurement semantics and bandwidth.'), bullet('ACS712 current accuracy remains unverified, and DHT11 measures ambient air rather than motor temperature.'), bullet('Therefore, applying the F.A.I.R. model to hardware measurements would be invalid. The F.A.I.R. anomaly shown for Stage IV only applies to that dataset recording.'), P('Hardware-specific reference workflow', 'H2X'), P('A separate, opt-in IsolationForest path has been scaffolded for two ADXL345 summaries: vibration_rms_g and vibration_p2p_g. It remains explicitly not ready until real, known-normal reference runs are captured. The capture tool requires at least 100 valid rows per run and separates a fit run from a calibration run. Current and ambient temperature are excluded from this initial hardware model.', 'BodyX'), PageBreak()]

# Page 8 - methodology and next steps.
story += [P('Complete operating methodology and validation plan', 'H1X'), P('Dataset demonstration method', 'H2X'), P('1. Inspect original HDF5, TSV, Excel and paper documentation. 2. Map each recording to its experiment stage without inventing a health label. 3. Extract fixed one-second windows at original 51.2 kHz with 50% overlap. 4. Split Stage I by recording into fit and holdout cohorts. 5. Fit Isolation Forest on fit windows only. 6. Derive score thresholds from holdout recording medians. 7. Apply the frozen model to Stages I-IV for exploratory comparison. 8. Display scores with experimental context and explicit non-diagnostic wording.', 'BodyX'), P('Live hardware method (required before status wording)', 'H2X'), story[-1] if False else Spacer(1,0)]
story += [P('1. Upload the updated integrated ESP32 sketch with unique boot_id. 2. Start FastAPI, Express, and Vite; keep Atlas ping successful and the backend as the only COM5 owner. 3. Confirm JSON values, sensor status and receipt cadence. 4. Capture a steady reference run with stable sensor mounting, supply, motor setup and environment. 5. Capture a separate calibration run under the same defined condition; do not split adjacent windows from one run across fit/calibration. 6. Train the separate hardware reference model from actual stored rows. 7. Review score distributions and false alarms over a separate run before choosing operational warnings. 8. Collect known degraded/fault conditions with independent inspection or controlled evidence before claiming diagnosis.', 'BodyX'), P('To help collect a baseline run', 'H2X'), P('A physical baseline requires your action. With the motor disconnected initially, upload the updated firmware and confirm the boot_id field, COM5 connection, null behavior and Atlas persistence. Then, only if your setup is mechanically secured and the supply and drive are current-limited for the motor rating, you can run the motor at its documented operating condition while the backend captures records. Keep the operator able to stop power immediately. Capture a separate second run for calibration; report the known setup and any changes. The software cannot certify a motor as healthy from one run.', 'BodyX'), P('Project completion checklist', 'H2X'), table([
    ['Area', 'Current state'],
    ['Dataset inspection and stage mapping', 'Complete; labels remain unknown per recording.'],
    ['Phase 2 preprocessing/features', 'Complete; 377 recordings, 1,131 windows, 32 candidate features.'],
    ['F.A.I.R. Isolation Forest', 'Complete and saved; 23 features, 1,000 trees; Stage I fit and grouped holdout.'],
    ['MERN/API/Atlas/serial', 'Implemented and previously physically verified by user; current code contains boot-aware dedup migration.'],
    ['ESP32 sensors', 'User reported physical outputs; ACS712 accuracy unverified; ADXL345 calibration limited; DHT11 ambient only.'],
    ['Hardware-specific anomaly reference', 'Scaffolded but not calibrated; API reports not ready. Requires separate real runs.'],
    ['Validated fault diagnosis', 'Not achieved; requires known health/fault references and independent evaluation.'],
], [2.15*inch, 4.95*inch]), PageBreak()]

# Page 9 - reproducibility, source files, plain status.
story += [P('Reproducibility, commands, and project map', 'H1X'), P('Start each local service in its own Windows PowerShell terminal from the project root.', 'BodyX'), P('<b>FastAPI ML service</b><br/><font name="Courier">Set-Location "C:\\Users\\Atul Sharma\\Documents\\Motor-Health-Monitoring\\ml-service"<br/>..\\.venv\\Scripts\\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000</font>', 'CodeX'), P('<b>Express backend</b><br/><font name="Courier">Set-Location "C:\\Users\\Atul Sharma\\Documents\\Motor-Health-Monitoring\\backend"<br/>npm.cmd start</font>', 'CodeX'), P('<b>React/Vite frontend</b><br/><font name="Courier">Set-Location "C:\\Users\\Atul Sharma\\Documents\\Motor-Health-Monitoring\\frontend"<br/>npm.cmd run dev</font>', 'CodeX'), P('Open http://127.0.0.1:5173. Close Arduino IDE Serial Monitor while Express owns COM5. Keep database secrets in backend/.env; never put them in reports or screenshots.', 'SmallX'), P('Key folders', 'H2X'), table([
    ['Folder', 'Contents'],
    ['dataset/raw and dataset/processed', 'Original source archives/workbook and generated manifests/features/quality tables.'],
    ['src', 'Python inspection, preprocessing and feature extraction pipeline.'],
    ['models', 'Saved F.A.I.R. model, exact feature list, calibration; hardware_live directory is created only after its own reference training.'],
    ['ml-service', 'FastAPI model loading, prediction and separately scaffolded hardware reference methods.'],
    ['backend', 'Express routes, Mongoose schemas, serial reader, persistence and tests.'],
    ['frontend', 'React/Vite pages, hardware telemetry and dataset anomaly views.'],
    ['hardware/esp32', 'Sensor test and integrated Arduino sketches.'],
    ['reports/results', 'Phase reports, CSV outputs and visualizations.'],
], [1.75*inch, 5.35*inch]), P('Verification already performed', 'H2X'), P('Backend serial/system tests, frontend route/integration tests, freshness tests, production build, Python syntax checks, and the saved model metadata API checks have passed in recent project work. The latest production build has non-blocking bundle-size and Chart.js module-splitting warnings. A test pass demonstrates software behavior; it is not equivalent to confirmed physical fault detection.', 'BodyX'), P('Primary project evidence files', 'H2X'), P('reports/phase1c_experimental_stage_mapping.md; reports/phase2_preprocessing_report.md; reports/phase3_isolation_forest_report.md; reports/phase4_anomaly_interpretation.md; reports/phase5c_integration_report.md; reports/phase6b_integrated_firmware_report.md; reports/phase6c_usb_serial_backend_report.md; reports/phase6d_live_dashboard_report.md.', 'SmallX'), P('Project conclusion', 'H2X'), P('The project has a complete dataset-based anomaly demonstration and a working sensor/serial/database/dashboard architecture. The principled next step is not to force the F.A.I.R. model onto different live sensor features. It is to upload the boot-aware firmware, collect separate documented reference runs, calibrate the hardware-specific model, and validate its false-alarm behavior before using any motor health wording.', 'CalloutX')]

doc.build(story)
print(OUTPUT)
