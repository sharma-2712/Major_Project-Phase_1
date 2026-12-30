const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const {
  parseSensorLine,
  validateSensorPayload,
  LineDelimitedJsonDecoder,
} = require('../services/sensorPayload')
const { upsertHardwareReading } = require('../services/serialReader')

function validPayload(overrides = {}) {
  return {
    device_id: 'esp32_motor_01',
    boot_id: '0123456789ABCDEF',
    timestamp_ms: 1234,
    current_a: null,
    accel_x_g: null,
    accel_y_g: null,
    accel_z_g: null,
    accel_magnitude_g: null,
    vibration_rms_g: null,
    vibration_p2p_g: null,
    temperature_c: null,
    humidity_percent: null,
    sensor_status: { acs712: 'unavailable', adxl345: 'unavailable', dht11: 'unavailable' },
    ...overrides,
  }
}

test('validates the complete sensor schema and preserves null measurements', () => {
  const payload = validPayload()
  const parsed = parseSensorLine(`${JSON.stringify(payload)}\r\n`)
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.value, payload)
  assert.equal(parsed.value.current_a, null)
  assert.equal(parsed.value.temperature_c, null)
})

test('accepts legacy records without a boot id and rejects malformed boot ids', () => {
  const legacy = validPayload()
  delete legacy.boot_id
  assert.equal(parseSensorLine(JSON.stringify(legacy)).ok, true)
  assert.equal(validateSensorPayload(validPayload({ boot_id: 'not-a-boot-id' })).code, 'invalid_boot_id')
})

test('rejects malformed JSON, invalid field types, and obsolete extra fields', () => {
  assert.equal(parseSensorLine('{broken').code, 'malformed_json')
  assert.equal(validateSensorPayload(validPayload({ humidity_percent: 101 })).code, 'invalid_humidity_percent')
  assert.equal(validateSensorPayload(validPayload({ current_a: '0.1' })).code, 'invalid_current_a')
  assert.equal(validateSensorPayload({ ...validPayload(), microphone_raw: null }).code, 'invalid_fields')
})

test('buffers incomplete lines and emits complete newline-delimited JSON only', () => {
  const lines = []
  const errors = []
  const decoder = new LineDelimitedJsonDecoder({ onLine: (line) => lines.push(line), onMalformed: (code) => errors.push(code) })
  const json = JSON.stringify(validPayload())
  decoder.push(Buffer.from(json.slice(0, 19)))
  assert.equal(lines.length, 0)
  decoder.push(Buffer.from(`${json.slice(19)}\n{bad}\n`))
  assert.equal(lines.length, 2)
  assert.equal(parseSensorLine(lines[0]).ok, true)
  assert.equal(parseSensorLine(lines[1]).code, 'malformed_json')
  decoder.push(Buffer.from('x'.repeat(8193)))
  decoder.push(Buffer.from('still-too-long\n'))
  assert.ok(errors.includes('line_too_large'))
})

test('upserts deduplicate within a boot and accept a reset timestamp from a new boot', async () => {
  const calls = []
  const records = new Set()
  const model = {
    async updateOne(filter, update, options) {
      calls.push({ filter, update, options })
      const key = `${filter.deviceId}:${filter.bootId}:${filter.esp32TimestampMs}`
      if (records.has(key)) return { upsertedCount: 0 }
      records.add(key)
      return { upsertedCount: 1 }
    },
  }
  const firstBoot = validPayload({ timestamp_ms: 12000 })
  const firstLine = JSON.stringify(firstBoot)
  assert.equal(await upsertHardwareReading(model, firstBoot, firstLine), 'inserted')
  assert.equal(await upsertHardwareReading(model, firstBoot, firstLine), 'duplicate')
  const afterReset = validPayload({ boot_id: 'FEDCBA9876543210', timestamp_ms: 2000 })
  assert.equal(await upsertHardwareReading(model, afterReset, JSON.stringify(afterReset)), 'inserted')
  assert.equal(await upsertHardwareReading(model, afterReset, JSON.stringify(afterReset)), 'duplicate')
  assert.deepEqual(calls[0].filter, { deviceId: firstBoot.device_id, bootId: firstBoot.boot_id, esp32TimestampMs: firstBoot.timestamp_ms })
  assert.deepEqual(calls[0].update.$setOnInsert.rawPayload, firstBoot)
  assert.equal(calls[0].update.$setOnInsert.rawJsonLine, firstLine)
  assert.equal(calls[0].options.upsert, true)
  assert.equal(records.size, 2)
})

test('detects the configured port and reconnects after a simulated close', async () => {
  const originalPort = process.env.SERIAL_PORT
  process.env.SERIAL_PORT = 'COM_TEST'
  class FakeSerialPort extends EventEmitter {
    static instances = []
    static async list() { return [{ path: 'COM_TEST', manufacturer: 'test' }] }
    constructor(options) { super(); this.options = options; this.isOpen = false; FakeSerialPort.instances.push(this) }
    open(callback) { this.isOpen = true; queueMicrotask(() => callback(null)) }
    close(callback) { this.isOpen = false; this.emit('close'); callback?.(null) }
  }
  const waitFor = async (predicate, timeoutMs = 4500) => {
    const started = Date.now()
    while (!(await predicate())) {
      if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for serial state')
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
  }
  const { startSerialReader, stopSerialReader, getSerialStatus } = require('../services/serialReader')
  try {
    await startSerialReader({ serialPortClass: FakeSerialPort })
    await waitFor(() => getSerialStatus().then((status) => status.connection === 'connected'))
    const first = FakeSerialPort.instances[0]
    assert.equal(first.options.baudRate, 115200)
    assert.equal((await getSerialStatus()).availablePorts[0].path, 'COM_TEST')
    first.close()
    await waitFor(() => getSerialStatus().then((status) => status.connection === 'connected' && FakeSerialPort.instances.length > 1))
    assert.ok(FakeSerialPort.instances.length >= 2)
  } finally {
    await stopSerialReader()
    if (originalPort === undefined) delete process.env.SERIAL_PORT
    else process.env.SERIAL_PORT = originalPort
  }
})
