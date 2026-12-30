const Recording = require('../models/Recording')
const AnalysisResult = require('../models/AnalysisResult')
const MonitoringHistory = require('../models/MonitoringHistory')
const { databaseStatus } = require('../config/database')
const { getRecording } = require('../lib/projectData')

async function analyzeRecording(req, res, next) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_request', message: 'Body must be a JSON object containing recordingId.' } })
  }
  const { recordingId } = req.body
  if (!recordingId || Object.keys(req.body).some((key) => key !== 'recordingId')) {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_request', message: 'Body must contain only recordingId.' } })
  }
  const datasetRecording = getRecording(recordingId)
  if (!datasetRecording) return res.status(404).json({ status: 'error', error: { code: 'recording_not_found', message: 'Recording ID was not found.' } })
  if (!databaseStatus().connected) {
    return res.status(503).json({ status: 'error', error: { code: 'database_unavailable', message: 'MongoDB must be connected to persist a new analysis.' } })
  }

  try {
    const mlBase = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000'
    const response = await fetch(`${mlBase}/predict/recording`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ recording_id: recordingId }), signal: AbortSignal.timeout(120000),
    })
    const prediction = await response.json()
    if (!response.ok) {
      const status = response.status === 404 ? 404 : response.status === 422 ? 422 : 502
      return res.status(status).json({ status: 'error', error: { code: 'ml_prediction_failed', message: prediction.detail?.message || 'ML service rejected the recording.' } })
    }

    const analysis = {
      recordingId,
      timestamp: datasetRecording.timestamp ? new Date(datasetRecording.timestamp) : null,
      experimentalStage: datasetRecording.experimentalStage || 'UNKNOWN',
      anomalyScore: prediction.anomaly_score,
      warningLevel: prediction.warning_level,
      modelVersion: prediction.model_version,
      aggregation: 'median_window_score_per_recording',
      windowCount: prediction.window_count,
      windowAnomalyScores: prediction.window_anomaly_scores,
      source: 'phase2_pipeline',
    }
    const identity = { recordingId, modelVersion: prediction.model_version }
    await Recording.updateOne({ recordingId }, { $set: {
      timestamp: analysis.timestamp, experimentalStage: analysis.experimentalStage, source: 'fair_dataset',
    } }, { upsert: true, runValidators: true })
    const existing = await AnalysisResult.exists(identity)
    const stored = await AnalysisResult.findOneAndUpdate(identity, { $set: analysis }, {
      upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true,
    }).lean()
    await MonitoringHistory.findOneAndUpdate(identity, { $set: {
      recordingId, timestamp: analysis.timestamp, experimentalStage: analysis.experimentalStage,
      anomalyScore: analysis.anomalyScore, warningLevel: analysis.warningLevel,
      modelVersion: analysis.modelVersion, source: 'phase2_pipeline',
    } }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true })
    return res.status(existing ? 200 : 201).json({ status: 'ok', data: stored, deduplicated: Boolean(existing) })
  } catch (error) { return next(error) }
}

module.exports = { analyzeRecording }
