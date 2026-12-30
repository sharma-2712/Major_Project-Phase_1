const RECORDING_ID_PATTERN = /^MOTOR-DC_[A-Za-z0-9_-]+$/

function validateRecordingId(req, res, next) {
  const value = req.params.id || req.body?.recordingId
  if (typeof value !== 'string' || !RECORDING_ID_PATTERN.test(value) || value.length > 120) {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_recording_id', message: 'recordingId has an invalid format.' } })
  }
  next()
}

function validateRecordingQuery(req, res, next) {
  const stage = req.query.stage
  if (stage && !['I', 'II', 'III', 'IV'].includes(stage)) {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_stage', message: 'stage must be I, II, III, or IV.' } })
  }
  const page = Number(req.query.page || 1)
  const limit = Number(req.query.limit || 50)
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_pagination', message: 'page must be positive and limit must be 1–100.' } })
  }
  req.pagination = { page, limit }
  next()
}

module.exports = { validateRecordingId, validateRecordingQuery }
