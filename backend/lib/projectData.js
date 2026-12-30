const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const PROJECT_ROOT = path.resolve(__dirname, '../..')
const paths = {
  manifest: path.join(PROJECT_ROOT, 'dataset', 'processed', 'recording_manifest.csv'),
  recordings: path.join(PROJECT_ROOT, 'results', 'phase3', 'recording_anomaly_summary.csv'),
  featureDataset: path.join(PROJECT_ROOT, 'dataset', 'processed', 'feature_dataset.csv'),
  stages: path.join(PROJECT_ROOT, 'results', 'phase3', 'stage_comparison.csv'),
  features: path.join(PROJECT_ROOT, 'models', 'feature_columns.json'),
  calibration: path.join(PROJECT_ROOT, 'models', 'anomaly_calibration.json'),
  model: path.join(PROJECT_ROOT, 'models', 'isolation_forest.joblib'),
  recordThresholds: path.join(PROJECT_ROOT, 'results', 'phase4', 'warning_thresholds.csv'),
}

function parseLine(line) {
  const fields = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { field += '"'; i += 1 } else quoted = !quoted
    } else if (char === ',' && !quoted) { fields.push(field); field = '' } else field += char
  }
  fields.push(field)
  return fields
}

function readCsv(file) {
  const content = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trimEnd()
  const lines = content.split(/\r?\n/)
  const headers = parseLine(lines.shift())
  return lines.filter(Boolean).map((line) => Object.fromEntries(parseLine(line).map((value, index) => [headers[index], value])))
}

function numberOrNull(value) {
  if (value === '' || value === undefined || value === null) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

let cache
function loadProjectData() {
  if (cache) return cache
  const manifest = readCsv(paths.manifest)
  const scoreRows = readCsv(paths.recordings)
  const featureRows = readCsv(paths.featureDataset)
  const stageRows = readCsv(paths.stages)
  const scoreById = new Map(scoreRows.map((row) => [row.recording_id, row]))
  const recordings = manifest.map((row) => {
    const score = scoreById.get(row.recording_id) || {}
    return {
      recordingId: row.recording_id,
      timestamp: row.timestamp || null,
      experimentalStage: row.stage_id,
      sampleCount: numberOrNull(row.sample_count),
      samplingFrequency: numberOrNull(row.sampling_frequency),
      labelStatus: row.label_status,
      referencePartition: score.reference_partition || null,
      anomalyScore: numberOrNull(score.recording_median_anomaly_score),
      meanAnomalyScore: numberOrNull(score.recording_mean_anomaly_score),
      maxAnomalyScore: numberOrNull(score.recording_max_anomaly_score),
      windowCount: numberOrNull(score.window_count) || 0,
    }
  })
  const calibration = JSON.parse(fs.readFileSync(paths.calibration, 'utf8'))
  const thresholdRows = readCsv(paths.recordThresholds)
  const recordingThresholds = Object.fromEntries(thresholdRows
    .filter((row) => row.score_aggregation === 'median_window_score_per_recording')
    .map((row) => [row.quantile, Number(row.threshold)]))
  const featureMetadata = JSON.parse(fs.readFileSync(paths.features, 'utf8'))
  const featureWindowsById = new Map()
  for (const row of featureRows) {
    const features = Object.fromEntries(Object.entries(row).filter(([key]) => ![
      'recording_id', 'file_path', 'stage_id', 'timestamp', 'label_status',
      'window_index', 'window_start_sample', 'window_end_sample_exclusive', 'window_start_seconds',
    ].includes(key)).map(([key, value]) => [key, numberOrNull(value)]))
    const windows = featureWindowsById.get(row.recording_id) || []
    windows.push({ windowIndex: Number(row.window_index), windowStartSeconds: numberOrNull(row.window_start_seconds), features })
    featureWindowsById.set(row.recording_id, windows)
  }
  const modelVersion = crypto.createHash('sha256').update(fs.readFileSync(paths.model)).digest('hex').slice(0, 16)
  const stageComparison = stageRows.map((row) => ({
    stageId: row.stage_id,
    recordingsInStage: Number(row.all_stage_recordings),
    recordingsEvaluated: Number(row.evaluated_recordings),
    windowsEvaluated: Number(row.evaluated_windows),
    medianWindowAnomalyScore: numberOrNull(row.median_window_anomaly_score),
    medianRecordingAnomalyScore: numberOrNull(row.median_recording_median_anomaly_score),
    anomalousWindowPercentQ95: numberOrNull(row.anomalous_window_percent_q95),
    anomalousWindowPercentQ975: numberOrNull(row.anomalous_window_percent_q975),
    anomalousWindowPercentQ99: numberOrNull(row.anomalous_window_percent_q99),
    anomalousRecordingPercentQ95: numberOrNull(row.anomalous_recording_percent_q95),
    evaluationNote: row.stage_id === 'I' ? 'Stage I calibration holdout only; fit recordings are excluded.' : 'All recordings in this experimental stage.',
  }))
  cache = { recordings, stageComparison, calibration, recordingThresholds, featureMetadata, modelVersion, featureWindowsById }
  return cache
}

function warningLevel(score, thresholds) {
  if (score === null || score === undefined) return null
  if (score <= thresholds.q95) return 'normal_like_behaviour'
  if (score <= thresholds.q975) return 'deviation_warning'
  return 'severe_anomaly_warning'
}

function listRecordings({ q, stage, page = 1, limit = 50, sort = 'timestamp_desc' } = {}) {
  const data = loadProjectData()
  let records = data.recordings
  if (stage) records = records.filter((record) => record.experimentalStage === stage)
  if (q) {
    const normalized = q.toLowerCase()
    records = records.filter((record) => record.recordingId.toLowerCase().includes(normalized))
  }
  records = [...records].sort((a, b) => {
    const left = a.timestamp || ''
    const right = b.timestamp || ''
    return sort === 'timestamp_asc' ? left.localeCompare(right) : right.localeCompare(left)
  }).map((record) => ({ ...record, warningLevel: warningLevel(record.anomalyScore, data.recordingThresholds), scoreSource: 'phase3_saved_score' }))
  const total = records.length
  const start = (page - 1) * limit
  return { items: records.slice(start, start + limit), page, limit, total, pages: Math.ceil(total / limit) }
}

function getRecording(recordingId) {
  const data = loadProjectData()
  const record = data.recordings.find((item) => item.recordingId === recordingId)
  return record ? { ...record, warningLevel: warningLevel(record.anomalyScore, data.recordingThresholds), scoreSource: 'phase3_saved_score' } : null
}

function getRecordingFeatures(recordingId) {
  return loadProjectData().featureWindowsById.get(recordingId) || null
}

function dashboardSummary() {
  const data = loadProjectData()
  const stageCounts = Object.fromEntries(['I', 'II', 'III', 'IV'].map((stageId) => [stageId, data.recordings.filter((record) => record.experimentalStage === stageId).length]))
  const latest = listRecordings({ page: 1, limit: 1 }).items[0] || null
  return {
    motor: { identification: 'FF180-2386', type: 'Brushed permanent-magnet DC motor' },
    mode: 'Dataset Demonstration',
    dataset: { totalRecordings: data.recordings.length, stageCounts, scoreSource: 'saved Phase 3 recording summaries' },
    latestDatasetRecording: latest,
    model: { algorithm: 'IsolationForest', modelVersion: data.modelVersion, featureCount: data.featureMetadata.feature_columns.length,
      nEstimators: data.calibration.model_parameters.n_estimators, trainingRecordings: data.calibration.stage_I_fit_recording_count,
      trainingWindows: data.calibration.stage_I_fit_window_count, holdoutRecordings: data.calibration.stage_I_calibration_recording_count },
    thresholds: { recordingMedian: data.recordingThresholds, window: data.calibration.window_thresholds },
    stageComparison: data.stageComparison,
  }
}

module.exports = { PROJECT_ROOT, loadProjectData, listRecordings, getRecording, getRecordingFeatures, dashboardSummary, warningLevel }
