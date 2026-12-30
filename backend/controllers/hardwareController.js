const HardwareSensorReading = require('../models/HardwareSensorReading')
const { databaseStatus } = require('../config/database')
const { getSerialStatus } = require('../services/serialReader')

const LATEST_READING_SORT = Object.freeze({ serverReceivedAt: -1, _id: -1 })

function databaseUnavailable(next) {
  const error = new Error('MongoDB is not connected; hardware readings are unavailable.')
  error.statusCode = 503
  next(error)
}

async function getHardwareStatus(_req, res, next) {
  try {
    const serial = await getSerialStatus({ refresh: true })
    return res.json({ status: 'ok', data: { serial, database: databaseStatus() } })
  } catch (error) { return next(error) }
}

function presentReading(document) {
  if (!document) return null
  return {
    id: String(document._id),
    device_id: document.deviceId,
    boot_id: document.bootId || 'legacy',
    timestamp_ms: document.esp32TimestampMs,
    server_received_at: document.serverReceivedAt,
    current_a: document.currentA,
    accel_x_g: document.accelXG,
    accel_y_g: document.accelYG,
    accel_z_g: document.accelZG,
    accel_magnitude_g: document.accelMagnitudeG,
    vibration_rms_g: document.vibrationRmsG,
    vibration_p2p_g: document.vibrationP2PG,
    temperature_c: document.temperatureC,
    humidity_percent: document.humidityPercent,
    sensor_status: document.sensorStatus,
    raw_payload: document.rawPayload,
  }
}

async function getHardwareLatest(_req, res, next) {
  if (!databaseStatus().connected) return databaseUnavailable(next)
  try {
    const item = await HardwareSensorReading.findOne().sort(LATEST_READING_SORT).lean()
    return res.json({ status: 'ok', data: presentReading(item) })
  } catch (error) { return next(error) }
}

function mlBaseUrl() {
  return process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000'
}

async function getHardwareAnomalyModelInfo(_req, res, next) {
  try {
    const response = await fetch(`${mlBaseUrl()}/hardware/model/info`, { signal: AbortSignal.timeout(5000) })
    const body = await response.json()
    if (!response.ok) return res.status(response.status).json(body)
    return res.json(body)
  } catch (_error) {
    return res.status(503).json({ status: 'error', error: { code: 'ml_service_unavailable', message: 'Hardware reference model service is unavailable.' } })
  }
}

async function getHardwareAnomalyLatest(_req, res, next) {
  if (!databaseStatus().connected) return databaseUnavailable(next)
  try {
    const item = await HardwareSensorReading.findOne().sort(LATEST_READING_SORT).lean()
    if (!item) return res.json({ status: 'ok', data: null, reason: 'no_hardware_readings' })
    if (!Number.isFinite(item.vibrationRmsG) || !Number.isFinite(item.vibrationP2PG)) {
      return res.json({ status: 'not_ready', data: { reading: presentReading(item), prediction: null }, reason: 'vibration_features_unavailable' })
    }
    const response = await fetch(`${mlBaseUrl()}/hardware/predict`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vibration_rms_g: item.vibrationRmsG, vibration_p2p_g: item.vibrationP2PG }),
      signal: AbortSignal.timeout(5000),
    })
    const body = await response.json()
    if (!response.ok) return res.status(response.status).json(body)
    return res.json({ status: 'ok', data: { reading: presentReading(item), prediction: body.data } })
  } catch (_error) {
    return res.status(503).json({ status: 'error', error: { code: 'hardware_anomaly_unavailable', message: 'Hardware readings or reference model could not be evaluated.' } })
  }
}

async function getHardwareHistory(req, res, next) {
  const pageText = req.query.page ?? '1'
  const limitText = req.query.limit ?? '50'
  const page = Number(pageText)
  const limit = Number(limitText)
  const deviceId = req.query.deviceId
  if (!/^\d+$/.test(String(pageText)) || !Number.isSafeInteger(page) || page < 1 ||
      !/^\d+$/.test(String(limitText)) || !Number.isInteger(limit) || limit < 1 || limit > 200) {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_pagination', message: 'page must be positive and limit must be 1–200.' } })
  }
  if (deviceId !== undefined && (typeof deviceId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(deviceId))) {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_device_id', message: 'deviceId must contain 1–64 letters, digits, underscores, or hyphens.' } })
  }
  if (!databaseStatus().connected) return databaseUnavailable(next)
  try {
    const filter = deviceId ? { deviceId } : {}
    const [items, total] = await Promise.all([
      HardwareSensorReading.find(filter).sort({ serverReceivedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      HardwareSensorReading.countDocuments(filter),
    ])
    return res.json({ status: 'ok', data: items.map(presentReading), pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
  } catch (error) { return next(error) }
}

module.exports = { getHardwareStatus, getHardwareLatest, getHardwareHistory, getHardwareAnomalyModelInfo, getHardwareAnomalyLatest, LATEST_READING_SORT }
