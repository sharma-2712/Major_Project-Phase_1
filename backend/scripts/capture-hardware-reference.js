const fs = require('node:fs')
const path = require('node:path')
const mongoose = require('mongoose')
const { connectDatabase, databaseStatus } = require('../config/database')
const HardwareSensorReading = require('../models/HardwareSensorReading')

const OUTPUT_DIR = path.resolve(__dirname, '../../results/hardware_reference')
const REQUIRED_FIELDS = ['run_id', 'role', 'device_id', 'boot_id', 'timestamp_ms', 'server_received_at', 'vibration_rms_g', 'vibration_p2p_g', 'adxl345_status']

function argsFrom(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 1) {
    const match = argv[index].match(/^--([a-z-]+)$/)
    if (!match || !argv[index + 1]) throw new Error(`Invalid argument: ${argv[index]}`)
    values[match[1]] = argv[++index]
  }
  const runId = values['run-id']
  const role = values.role
  const durationSeconds = Number(values['duration-seconds'])
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(runId || '')) throw new Error('--run-id must be 3–64 letters, digits, underscores, or hyphens.')
  if (!['fit', 'calibration'].includes(role)) throw new Error('--role must be fit or calibration.')
  if (!Number.isInteger(durationSeconds) || durationSeconds < 120 || durationSeconds > 1800) throw new Error('--duration-seconds must be 120–1800.')
  return { runId, role, durationSeconds }
}

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function toCsv(rows) {
  return [REQUIRED_FIELDS.join(','), ...rows.map((row) => REQUIRED_FIELDS.map((field) => csvCell(row[field])).join(','))].join('\n') + '\n'
}

function qualifyingReading(document, runId, role) {
  const payload = document.rawPayload || {}
  const rms = payload.vibration_rms_g
  const p2p = payload.vibration_p2p_g
  if (document.bootId === 'legacy' || !/^[A-Fa-f0-9]{16}$/.test(document.bootId || '')) return null
  if (!document.sensorStatus?.adxl345?.startsWith('sampled_0x53')) return null
  if (!Number.isFinite(rms) || rms < 0 || !Number.isFinite(p2p) || p2p < 0) return null
  return {
    run_id: runId,
    role,
    device_id: document.deviceId,
    boot_id: document.bootId,
    timestamp_ms: document.esp32TimestampMs,
    server_received_at: new Date(document.serverReceivedAt).toISOString(),
    vibration_rms_g: rms,
    vibration_p2p_g: p2p,
    adxl345_status: document.sensorStatus.adxl345,
  }
}

async function main() {
  const { runId, role, durationSeconds } = argsFrom(process.argv.slice(2))
  await connectDatabase()
  if (!databaseStatus().connected) throw new Error('MongoDB Atlas is not connected; no reference rows were captured.')
  const startAt = new Date()
  const stopAt = startAt.getTime() + durationSeconds * 1000
  const captured = new Map()
  let lastProgress = 0
  console.log(`Capturing actual ADXL345 vibration summaries for run=${runId}, role=${role}, duration=${durationSeconds}s.`)
  console.log('Keep the motor at the intended steady reference condition. Current is excluded because ACS712 accuracy is unverified.')
  while (Date.now() < stopAt) {
    const documents = await HardwareSensorReading.find({ deviceId: 'esp32_motor_01', serverReceivedAt: { $gte: startAt } })
      .sort({ serverReceivedAt: 1, _id: 1 }).limit(2000).lean()
    for (const document of documents) {
      const key = String(document._id)
      if (captured.has(key)) continue
      const row = qualifyingReading(document, runId, role)
      if (row) captured.set(key, row)
    }
    const elapsed = Math.floor((Date.now() - startAt.getTime()) / 1000)
    if (elapsed - lastProgress >= 30) {
      console.log(`elapsed_s=${elapsed}; valid_reference_rows=${captured.size}`)
      lastProgress = elapsed
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  const rows = [...captured.values()]
  fs.mkdirSync(OUTPUT_DIR, { recursive: true })
  const outputPath = path.join(OUTPUT_DIR, `${runId}.csv`)
  fs.writeFileSync(outputPath, toCsv(rows), { encoding: 'utf8', flag: 'wx' })
  console.log(`Saved ${rows.length} actual, ADXL345-valid rows to ${outputPath}`)
  if (rows.length < 100) throw new Error(`Only ${rows.length} qualifying records captured; at least 100 are required for this run. The file was preserved for review.`)
}

module.exports = { argsFrom, qualifyingReading, toCsv }

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || 'Reference capture failed.')
    process.exitCode = 1
  }).finally(() => mongoose.disconnect())
}
