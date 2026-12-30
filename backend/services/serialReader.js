const { databaseStatus } = require('../config/database')
const HardwareSensorReading = require('../models/HardwareSensorReading')
const { parseSensorLine, LineDelimitedJsonDecoder } = require('./sensorPayload')

const BAUD_RATE = 115200
const RECONNECT_INTERVAL_MS = 3000
const MAX_PENDING_RECORDS = 1000

let SerialPortClass = null
let serviceStarted = false
let timer = null
let activePort = null
let connecting = false
let processing = Promise.resolve()
let flushing = false
const pending = []
const state = {
  connection: 'stopped',
  configuredPort: process.env.SERIAL_PORT?.trim() || null,
  baudRate: BAUD_RATE,
  availablePorts: [],
  lastError: null,
  lastLineAt: null,
  lastValidReadingAt: null,
  lastPersistedAt: null,
  lastDatabaseOperationAt: null,
  lastDeviceId: null,
  lastBootId: null,
  lastEsp32TimestampMs: null,
  receivedLines: 0,
  validLines: 0,
  malformedLines: 0,
  rejectedLines: 0,
  insertedRecords: 0,
  duplicateRecords: 0,
  queuedRecords: 0,
  droppedPendingRecords: 0,
}

function safeErrorCode(error) {
  const code = String(error?.code || error?.name || 'SERIAL_ERROR')
  return /^[A-Za-z0-9_-]{1,48}$/.test(code) ? code : 'SERIAL_ERROR'
}

function safePort(port) {
  return {
    path: port.path,
    manufacturer: typeof port.manufacturer === 'string' ? port.manufacturer.slice(0, 100) : null,
    vendorId: port.vendorId || null,
    productId: port.productId || null,
  }
}

async function refreshAvailablePorts() {
  if (!SerialPortClass) return state.availablePorts
  try {
    const ports = await SerialPortClass.list()
    state.availablePorts = ports.map(safePort)
    return state.availablePorts
  } catch (error) {
    state.lastError = `PORT_LIST_${safeErrorCode(error)}`
    state.availablePorts = []
    return []
  }
}

function toReadingDocument(payload, rawLine, serverReceivedAt = new Date()) {
  return {
    deviceId: payload.device_id,
    bootId: payload.boot_id || 'legacy',
    esp32TimestampMs: payload.timestamp_ms,
    serverReceivedAt,
    currentA: payload.current_a,
    accelXG: payload.accel_x_g,
    accelYG: payload.accel_y_g,
    accelZG: payload.accel_z_g,
    accelMagnitudeG: payload.accel_magnitude_g,
    vibrationRmsG: payload.vibration_rms_g,
    vibrationP2PG: payload.vibration_p2p_g,
    temperatureC: payload.temperature_c,
    humidityPercent: payload.humidity_percent,
    sensorStatus: payload.sensor_status,
    rawPayload: payload,
    rawJsonLine: rawLine,
  }
}

async function upsertHardwareReading(model, payload, rawLine, serverReceivedAt = new Date()) {
  const document = toReadingDocument(payload, rawLine, serverReceivedAt)
  try {
    const result = await model.updateOne(
      { deviceId: document.deviceId, bootId: document.bootId, esp32TimestampMs: document.esp32TimestampMs },
      { $setOnInsert: document },
      { upsert: true, runValidators: true },
    )
    return result.upsertedCount === 1 ? 'inserted' : 'duplicate'
  } catch (error) {
    if (error?.code === 11000) return 'duplicate'
    throw error
  }
}

async function persistOrQueue(item) {
  if (!databaseStatus().connected) {
    if (pending.length >= MAX_PENDING_RECORDS) {
      pending.shift()
      state.droppedPendingRecords += 1
    }
    pending.push(item)
    state.queuedRecords += 1
    state.lastError = 'DATABASE_UNAVAILABLE_RECORD_QUEUED'
    return
  }
  try {
    const result = await upsertHardwareReading(HardwareSensorReading, item.payload, item.rawLine, item.serverReceivedAt)
    if (result === 'inserted') {
      state.insertedRecords += 1
      state.lastPersistedAt = new Date().toISOString()
    }
    else state.duplicateRecords += 1
    state.lastDatabaseOperationAt = new Date().toISOString()
    state.lastError = null
  } catch (error) {
    if (pending.length < MAX_PENDING_RECORDS) {
      pending.push(item)
      state.queuedRecords += 1
    } else {
      state.droppedPendingRecords += 1
    }
    state.lastError = `PERSIST_${safeErrorCode(error)}`
  }
}

async function flushPending() {
  if (flushing || !databaseStatus().connected || pending.length === 0) return
  flushing = true
  try {
    while (pending.length && databaseStatus().connected) {
      const item = pending.shift()
      try {
        const result = await upsertHardwareReading(HardwareSensorReading, item.payload, item.rawLine, item.serverReceivedAt)
        if (result === 'inserted') {
          state.insertedRecords += 1
          state.lastPersistedAt = new Date().toISOString()
        }
        else state.duplicateRecords += 1
        state.lastDatabaseOperationAt = new Date().toISOString()
        state.lastError = null
      } catch (error) {
        pending.unshift(item)
        state.lastError = `PERSIST_${safeErrorCode(error)}`
        break
      }
    }
  } finally {
    flushing = false
  }
}

async function handleLine(line) {
  state.receivedLines += 1
  state.lastLineAt = new Date().toISOString()
  const parsed = parseSensorLine(line)
  if (!parsed.ok) {
    if (parsed.code === 'malformed_json' || parsed.code === 'line_too_large') state.malformedLines += 1
    else state.rejectedLines += 1
    state.lastError = `LINE_${parsed.code.toUpperCase()}`
    return
  }
  state.validLines += 1
  state.lastValidReadingAt = new Date().toISOString()
  state.lastDeviceId = parsed.value.device_id
  state.lastBootId = parsed.value.boot_id || 'legacy'
  state.lastEsp32TimestampMs = parsed.value.timestamp_ms
  await persistOrQueue({ payload: parsed.value, rawLine: line, serverReceivedAt: new Date() })
}

const decoder = new LineDelimitedJsonDecoder({
  onLine(line) {
    processing = processing.then(() => handleLine(line)).catch((error) => {
      state.lastError = `PROCESS_${safeErrorCode(error)}`
    })
  },
  onMalformed(code) {
    state.receivedLines += 1
    state.malformedLines += 1
    state.lastError = `LINE_${code.toUpperCase()}`
  },
})

function openConfiguredPort() {
  if (!state.configuredPort || activePort || connecting || !SerialPortClass) return
  const available = state.availablePorts.some((port) => port.path.toLowerCase() === state.configuredPort.toLowerCase())
  if (!available) {
    state.connection = 'configured_port_not_found'
    return
  }
  connecting = true
  state.connection = 'connecting'
  let port
  try {
    port = new SerialPortClass({ path: state.configuredPort, baudRate: BAUD_RATE, autoOpen: false })
  } catch (error) {
    connecting = false
    state.connection = 'open_failed'
    state.lastError = `PORT_${safeErrorCode(error)}`
    return
  }
  port.on('data', (chunk) => decoder.push(chunk))
  port.on('error', (error) => {
    state.lastError = `PORT_${safeErrorCode(error)}`
  })
  port.on('close', () => {
    if (activePort === port) activePort = null
    connecting = false
    if (serviceStarted) state.connection = 'disconnected'
  })
  port.open((error) => {
    connecting = false
    if (error) {
      state.connection = 'open_failed'
      state.lastError = `PORT_${safeErrorCode(error)}`
      return
    }
    activePort = port
    state.connection = 'connected'
    state.lastError = null
    decoder.buffer = ''
    decoder.discarding = false
  })
}

async function serviceTick() {
  await refreshAvailablePorts()
  openConfiguredPort()
  await flushPending()
}

async function startSerialReader({ serialPortClass = null } = {}) {
  if (serviceStarted) return getSerialStatus()
  serviceStarted = true
  state.configuredPort = process.env.SERIAL_PORT?.trim() || null
  if (!state.configuredPort) state.connection = 'port_not_configured'
  try {
    if (serialPortClass) SerialPortClass = serialPortClass
    else ({ SerialPort: SerialPortClass } = require('serialport'))
  } catch (error) {
    state.connection = 'serialport_dependency_missing'
    state.lastError = `DEPENDENCY_${safeErrorCode(error)}`
    return getSerialStatus()
  }
  await serviceTick()
  timer = setInterval(() => { serviceTick().catch((error) => { state.lastError = `SERVICE_${safeErrorCode(error)}` }) }, RECONNECT_INTERVAL_MS)
  timer.unref?.()
  return getSerialStatus()
}

async function stopSerialReader() {
  serviceStarted = false
  if (timer) clearInterval(timer)
  timer = null
  const port = activePort
  activePort = null
  connecting = false
  if (port?.isOpen) await new Promise((resolve) => port.close(() => resolve()))
  state.connection = 'stopped'
}

async function getSerialStatus({ refresh = false } = {}) {
  if (refresh && !SerialPortClass) {
    try { ({ SerialPort: SerialPortClass } = require('serialport')) } catch (error) {
      state.lastError = `DEPENDENCY_${safeErrorCode(error)}`
    }
  }
  if (refresh && SerialPortClass) await refreshAvailablePorts()
  return {
    connection: state.connection,
    configuredPort: state.configuredPort,
    baudRate: state.baudRate,
    availablePorts: [...state.availablePorts],
    lastError: state.lastError,
    lastLineAt: state.lastLineAt,
    lastValidReadingAt: state.lastValidReadingAt,
    lastPersistedAt: state.lastPersistedAt,
    lastDatabaseOperationAt: state.lastDatabaseOperationAt,
    lastDeviceId: state.lastDeviceId,
    lastBootId: state.lastBootId,
    lastEsp32TimestampMs: state.lastEsp32TimestampMs,
    receivedLines: state.receivedLines,
    validLines: state.validLines,
    malformedLines: state.malformedLines,
    rejectedLines: state.rejectedLines,
    insertedRecords: state.insertedRecords,
    duplicateRecords: state.duplicateRecords,
    queuedRecords: state.queuedRecords,
    droppedPendingRecords: state.droppedPendingRecords,
    pendingRecords: pending.length,
    databaseConnected: databaseStatus().connected,
  }
}

module.exports = {
  BAUD_RATE,
  startSerialReader,
  stopSerialReader,
  getSerialStatus,
  parseSensorLine,
  upsertHardwareReading,
  toReadingDocument,
}
