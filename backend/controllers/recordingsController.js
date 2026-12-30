const { getRecording, getRecordingFeatures, listRecordings } = require('../lib/projectData')

function getRecordings(req, res) {
  const result = listRecordings({ q: req.query.q, stage: req.query.stage, sort: req.query.sort, ...req.pagination })
  res.json({ status: 'ok', data: result.items, pagination: { page: result.page, limit: result.limit, total: result.total, pages: result.pages } })
}

function getRecordingById(req, res) {
  const recording = getRecording(req.params.id)
  if (!recording) return res.status(404).json({ status: 'error', error: { code: 'recording_not_found', message: 'Recording ID was not found in the project manifest.' } })
  return res.json({ status: 'ok', data: recording })
}

function getRecordingFeaturesById(req, res) {
  const recording = getRecording(req.params.id)
  if (!recording) return res.status(404).json({ status: 'error', error: { code: 'recording_not_found', message: 'Recording ID was not found in the project manifest.' } })
  const windows = getRecordingFeatures(req.params.id)
  if (!windows) return res.status(404).json({ status: 'error', error: { code: 'features_not_found', message: 'No Phase 2 feature windows were found for this recording.' } })
  return res.json({ status: 'ok', data: { recordingId: req.params.id, experimentalStage: recording.experimentalStage, timestamp: recording.timestamp, windows, source: 'phase2_feature_dataset' } })
}

module.exports = { getRecordings, getRecordingById, getRecordingFeaturesById }
