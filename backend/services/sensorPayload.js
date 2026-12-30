const REQUIRED_FIELDS = [
  'device_id', 'timestamp_ms', 'current_a', 'accel_x_g', 'accel_y_g', 'accel_z_g',
  'accel_magnitude_g', 'vibration_rms_g', 'vibration_p2p_g', 'temperature_c',
  'humidity_percent', 'sensor_status',
]
const SENSOR_STATUS_FIELDS = ['acs712', 'adxl345', 'dht11']
const MEASUREMENT_FIELDS = [
  'current_a', 'accel_x_g', 'accel_y_g', 'accel_z_g', 'accel_magnitude_g',
  'vibration_rms_g', 'vibration_p2p_g', 'temperature_c', 'humidity_percent',
]
const MAX_LINE_BYTES = 8192

function validateSensorPayload(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, code: 'invalid_object' }
  const keys = Object.keys(value).sort()
  const expected = [...REQUIRED_FIELDS].sort()
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    const withBootId = [...expected, 'boot_id'].sort()
    if (keys.length !== withBootId.length || keys.some((key, index) => key !== withBootId[index])) {
      return { ok: false, code: 'invalid_fields' }
    }
  }
  if (typeof value.device_id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value.device_id)) {
    return { ok: false, code: 'invalid_device_id' }
  }
  if (!Number.isSafeInteger(value.timestamp_ms) || value.timestamp_ms < 0) {
    return { ok: false, code: 'invalid_timestamp_ms' }
  }
  if (Object.hasOwn(value, 'boot_id') && (typeof value.boot_id !== 'string' || !/^[A-Fa-f0-9]{16}$/.test(value.boot_id))) {
    return { ok: false, code: 'invalid_boot_id' }
  }
  for (const field of MEASUREMENT_FIELDS) {
    if (value[field] !== null && (typeof value[field] !== 'number' || !Number.isFinite(value[field]))) {
      return { ok: false, code: `invalid_${field}` }
    }
  }
  if (value.humidity_percent !== null && (value.humidity_percent < 0 || value.humidity_percent > 100)) {
    return { ok: false, code: 'invalid_humidity_percent' }
  }
  const status = value.sensor_status
  if (!status || typeof status !== 'object' || Array.isArray(status)) return { ok: false, code: 'invalid_sensor_status' }
  const statusKeys = Object.keys(status).sort()
  const expectedStatusKeys = [...SENSOR_STATUS_FIELDS].sort()
  if (statusKeys.length !== expectedStatusKeys.length || statusKeys.some((key, index) => key !== expectedStatusKeys[index])) {
    return { ok: false, code: 'invalid_sensor_status_fields' }
  }
  if (SENSOR_STATUS_FIELDS.some((sensor) => typeof status[sensor] !== 'string' || status[sensor].length < 1 || status[sensor].length > 120)) {
    return { ok: false, code: 'invalid_sensor_status_value' }
  }
  return { ok: true, value }
}

function parseSensorLine(line) {
  if (typeof line !== 'string') return { ok: false, code: 'invalid_line' }
  const trimmed = line.trim()
  if (!trimmed) return { ok: false, code: 'empty_line' }
  if (Buffer.byteLength(trimmed, 'utf8') > MAX_LINE_BYTES) return { ok: false, code: 'line_too_large' }
  let parsed
  try { parsed = JSON.parse(trimmed) } catch (_error) { return { ok: false, code: 'malformed_json' } }
  return validateSensorPayload(parsed)
}

class LineDelimitedJsonDecoder {
  constructor({ onLine, onMalformed, maxLineBytes = MAX_LINE_BYTES }) {
    this.onLine = onLine
    this.onMalformed = onMalformed
    this.maxLineBytes = maxLineBytes
    this.buffer = ''
    this.discarding = false
  }

  push(chunk) {
    let remaining = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
    while (remaining.length) {
      if (this.discarding) {
        const newline = remaining.indexOf('\n')
        if (newline < 0) return
        this.onMalformed?.('line_too_large')
        this.discarding = false
        remaining = remaining.slice(newline + 1)
        continue
      }
      const newline = remaining.indexOf('\n')
      if (newline >= 0) {
        const line = `${this.buffer}${remaining.slice(0, newline)}`.replace(/\r$/, '')
        this.buffer = ''
        if (Buffer.byteLength(line, 'utf8') > this.maxLineBytes) this.onMalformed?.('line_too_large')
        else if (line.trim()) this.onLine?.(line)
        remaining = remaining.slice(newline + 1)
        continue
      }
      this.buffer += remaining
      remaining = ''
      if (Buffer.byteLength(this.buffer, 'utf8') > this.maxLineBytes) {
        this.buffer = ''
        this.discarding = true
      }
    }
  }
}

module.exports = {
  REQUIRED_FIELDS,
  SENSOR_STATUS_FIELDS,
  MEASUREMENT_FIELDS,
  MAX_LINE_BYTES,
  validateSensorPayload,
  parseSensorLine,
  LineDelimitedJsonDecoder,
}
