const mongoose = require('mongoose')

const analysisResultSchema = new mongoose.Schema({
  recordingId: { type: String, required: true, index: true },
  timestamp: { type: Date, default: null },
  experimentalStage: { type: String, enum: ['I', 'II', 'III', 'IV', 'UNKNOWN'], required: true },
  anomalyScore: { type: Number, required: true, min: 0, max: 1 },
  warningLevel: { type: String, enum: ['normal_like_behaviour', 'deviation_warning', 'severe_anomaly_warning'], required: true },
  modelVersion: { type: String, required: true },
  aggregation: { type: String, enum: ['median_window_score_per_recording'], required: true },
  windowCount: { type: Number, required: true, min: 1 },
  windowAnomalyScores: { type: [Number], required: true },
  source: { type: String, enum: ['phase2_pipeline'], default: 'phase2_pipeline' },
}, { timestamps: true, strict: true })
analysisResultSchema.index({ recordingId: 1, modelVersion: 1 }, { unique: true })

module.exports = mongoose.models.AnalysisResult || mongoose.model('AnalysisResult', analysisResultSchema)
