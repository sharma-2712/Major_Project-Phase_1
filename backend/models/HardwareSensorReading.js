const mongoose = require('mongoose')

const sensorStatusSchema = new mongoose.Schema({
  acs712: { type: String, required: true, maxlength: 120 },
  adxl345: { type: String, required: true, maxlength: 120 },
  dht11: { type: String, required: true, maxlength: 120 },
}, { _id: false, strict: 'throw' })

const hardwareSensorReadingSchema = new mongoose.Schema({
  deviceId: { type: String, required: true, trim: true, maxlength: 64 },
  bootId: { type: String, required: true, default: 'legacy', match: /^(legacy|[A-Fa-f0-9]{16})$/ },
  esp32TimestampMs: { type: Number, required: true, min: 0 },
  serverReceivedAt: { type: Date, required: true, default: Date.now, index: true },
  currentA: { type: Number, default: null },
  accelXG: { type: Number, default: null },
  accelYG: { type: Number, default: null },
  accelZG: { type: Number, default: null },
  accelMagnitudeG: { type: Number, default: null },
  vibrationRmsG: { type: Number, default: null },
  vibrationP2PG: { type: Number, default: null },
  temperatureC: { type: Number, default: null },
  humidityPercent: { type: Number, default: null },
  sensorStatus: { type: sensorStatusSchema, required: true },
  rawPayload: { type: mongoose.Schema.Types.Mixed, required: true },
  rawJsonLine: { type: String, required: true, maxlength: 8192, select: false },
}, {
  collection: 'hardware_sensor_readings',
  timestamps: true,
  strict: 'throw',
})

hardwareSensorReadingSchema.index({ deviceId: 1, bootId: 1, esp32TimestampMs: 1 }, { unique: true })

module.exports = mongoose.models.HardwareSensorReading
  || mongoose.model('HardwareSensorReading', hardwareSensorReadingSchema)
