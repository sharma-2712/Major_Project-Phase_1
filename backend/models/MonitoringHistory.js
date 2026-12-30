const mongoose = require('mongoose')

const monitoringHistorySchema = new mongoose.Schema({
  recordingId: { type: String, required: true, index: true },
  timestamp: { type: Date, default: null },
  experimentalStage: { type: String, enum: ['I', 'II', 'III', 'IV', 'UNKNOWN'], required: true },
  anomalyScore: { type: Number, required: true, min: 0, max: 1 },
  warningLevel: { type: String, enum: ['normal_like_behaviour', 'deviation_warning', 'severe_anomaly_warning'], required: true },
  modelVersion: { type: String, required: true },
  source: { type: String, enum: ['phase2_pipeline'], default: 'phase2_pipeline' },
}, { timestamps: true, strict: true })
monitoringHistorySchema.index({ recordingId: 1, modelVersion: 1 }, { unique: true })

module.exports = mongoose.models.MonitoringHistory || mongoose.model('MonitoringHistory', monitoringHistorySchema)
