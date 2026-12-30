const mongoose = require('mongoose')

const recordingSchema = new mongoose.Schema({
  recordingId: { type: String, required: true, unique: true, index: true },
  timestamp: { type: Date, default: null },
  experimentalStage: { type: String, enum: ['I', 'II', 'III', 'IV', 'UNKNOWN'], required: true },
  source: { type: String, enum: ['fair_dataset'], default: 'fair_dataset' },
}, { timestamps: true, strict: true })

module.exports = mongoose.models.Recording || mongoose.model('Recording', recordingSchema)
