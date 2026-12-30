const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const net = require('node:net')
const path = require('node:path')

const projectRoot = path.resolve(__dirname, '..')
const python = path.join(projectRoot, '.venv', 'Scripts', 'python.exe')
let mlProcess
let apiServer

async function freePort() {
  const server = net.createServer()
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}

async function waitForMl(baseUrl, child) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (child.exitCode !== null) throw new Error('FastAPI process exited during startup.')
    try {
      const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(700) })
      if (response.ok && (await response.json()).model_loaded) return
    } catch (_error) { /* wait while Uvicorn loads the saved artifacts */ }
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  throw new Error('FastAPI did not load the saved model before the startup timeout.')
}

async function request(base, route, options) {
  const response = await fetch(`${base}${route}`, options)
  let body = {}
  try { body = await response.json() } catch (_error) { /* body shape is asserted by the caller */ }
  return { response, body }
}

async function main() {
  const mlPort = await freePort()
  const mlUrl = `http://127.0.0.1:${mlPort}`
  const childEnv = { ...process.env }
  delete childEnv.MONGODB_URI
  delete childEnv.MONGODB_DB_NAME
  mlProcess = spawn(python, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(mlPort)], {
    cwd: path.join(projectRoot, 'ml-service'), env: childEnv, windowsHide: true, stdio: 'ignore',
  })
  await waitForMl(mlUrl, mlProcess)

  process.env.ML_SERVICE_URL = mlUrl
  const { app } = require('./server')
  apiServer = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => { apiServer.once('listening', resolve); apiServer.once('error', reject) })
  const api = `http://127.0.0.1:${apiServer.address().port}/api`
  const checks = []

  const health = await request(api, '/health')
  assert.equal(health.response.status, 200)
  assert.equal(health.body.mlService.model_loaded, true)
  assert.equal(health.body.database.connected, false)
  checks.push('Express health reports loaded FastAPI model and disconnected test database')

  const hardwareStatus = await request(api, '/hardware/status')
  assert.equal(hardwareStatus.response.status, 200)
  assert.equal(hardwareStatus.body.status, 'ok')
  assert.equal(hardwareStatus.body.data.serial.baudRate, 115200)
  assert.equal(typeof hardwareStatus.body.data.serial.availablePorts, 'object')
  assert.equal(hardwareStatus.body.data.database.connected, false)
  const hardwareLatest = await request(api, '/hardware/latest')
  assert.equal(hardwareLatest.response.status, 503)
  const hardwareHistory = await request(api, '/hardware/history?limit=999')
  assert.equal(hardwareHistory.response.status, 400)
  const unavailableHardwareHistory = await request(api, '/hardware/history?limit=5')
  assert.equal(unavailableHardwareHistory.response.status, 503)
  checks.push('USB hardware status is available without Atlas; pagination validates and history safely reports unavailable persistence')

  const hardwareModelInfo = await request(api, '/hardware/anomaly/model-info')
  assert.equal(hardwareModelInfo.response.status, 200)
  assert.equal(hardwareModelInfo.body.status, 'not_ready')
  assert.equal(hardwareModelInfo.body.data.available, false)
  const hardwareAnomaly = await request(api, '/hardware/anomaly/latest')
  assert.equal(hardwareAnomaly.response.status, 503)
  checks.push('live hardware model remains explicitly not ready without a real reference capture; no health result is fabricated')

  const summary = await request(api, '/dashboard/summary')
  assert.equal(summary.response.status, 200)
  assert.equal(summary.body.data.dataset.totalRecordings, 377)
  assert.equal(summary.body.data.stageComparison.length, 4)
  checks.push('dashboard summary returns all 377 recordings and four stage summaries')

  const list = await request(api, '/recordings?limit=2')
  assert.equal(list.response.status, 200)
  assert.equal(list.body.data.length, 2)
  assert.equal(typeof list.body.data[0].recordingId, 'string')
  const recordingId = list.body.data[0].recordingId
  const detail = await request(api, `/recordings/${encodeURIComponent(recordingId)}`)
  assert.equal(detail.response.status, 200)
  assert.equal(typeof detail.body.data.experimentalStage, 'string')
  const features = await request(api, `/recordings/${encodeURIComponent(recordingId)}/features`)
  assert.equal(features.response.status, 200)
  assert.equal(features.body.data.windows.length, 3)
  assert.equal(typeof features.body.data.windows[0].features.vibration_mean, 'number')
  checks.push('recording list, detail, and three Phase 2 feature windows have the expected response types')

  const model = await request(api, '/model/info')
  assert.equal(model.response.status, 200)
  assert.equal(model.body.data.algorithm, 'IsolationForest')
  assert.equal(model.body.data.n_features, 23)
  assert.equal(model.body.data.n_estimators, 1000)
  const thresholds = model.body.data.thresholds.recording_median
  assert.ok(Math.abs(thresholds.q95 - 0.5107014124718938) < 1e-12)
  assert.ok(Math.abs(thresholds.q975 - 0.5437475950083304) < 1e-12)
  assert.ok(Math.abs(thresholds.q99 - 0.5460528472176572) < 1e-12)
  checks.push('model info returns 23 features, 1,000 trees, and exact Phase 4 recording thresholds')

  const allowedCors = await fetch(`${api}/dashboard/summary`, { headers: { origin: 'http://localhost:5173' } })
  assert.equal(allowedCors.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  const blockedCors = await fetch(`${api}/dashboard/summary`, { headers: { origin: 'http://unapproved.example' } })
  assert.equal(blockedCors.status, 403)
  checks.push('configured frontend origin is allowed and an unapproved origin is rejected')

  const invalidId = await request(api, '/recordings/not-a-recording-id')
  assert.equal(invalidId.response.status, 400)
  const invalidStage = await request(api, '/recordings?stage=XX')
  assert.equal(invalidStage.response.status, 400)
  const missingParameter = await request(api, '/analyze', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  })
  assert.equal(missingParameter.response.status, 400)
  const unknownRecording = await request(api, '/recordings/MOTOR-DC_not_in_manifest')
  assert.equal(unknownRecording.response.status, 404)
  const malformedJson = await request(api, '/analyze', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
  })
  assert.equal(malformedJson.response.status, 400)
  assert.equal(malformedJson.body.error.code, 'invalid_json')
  checks.push('invalid IDs/stage, missing parameter, unknown recording, and malformed JSON return 400/404 safely')

  const unpersistedAnalysis = await request(api, '/analyze', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ recordingId }),
  })
  assert.equal(unpersistedAnalysis.response.status, 503)
  assert.equal(unpersistedAnalysis.body.error.code, 'database_unavailable')
  const unavailableHistory = await request(api, '/history')
  assert.equal(unavailableHistory.response.status, 503)
  checks.push('analysis and history do not claim persistence when the isolated test has no database connection')

  const directInvalidPrediction = await request(mlUrl, '/predict', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ features: {} }),
  })
  assert.equal(directInvalidPrediction.response.status, 422)
  const invalidRecordingData = await request(mlUrl, '/predict/recording', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ recording_id: 'MOTOR-DC_2099_01_01_00_00_00_missing' }),
  })
  assert.equal(invalidRecordingData.response.status, 404)
  checks.push('FastAPI rejects missing feature payloads and unavailable recording data')

  const unavailablePort = await freePort()
  process.env.ML_SERVICE_URL = `http://127.0.0.1:${unavailablePort}`
  const degradedHealth = await request(api, '/health')
  assert.equal(degradedHealth.response.status, 200)
  assert.equal(degradedHealth.body.status, 'degraded')
  assert.equal(degradedHealth.body.mlService.reachable, false)
  const unavailableModel = await request(api, '/model/info')
  assert.equal(unavailableModel.response.status, 503)
  assert.equal(unavailableModel.body.error.code, 'service_unavailable')
  checks.push('missing FastAPI service produces degraded health and a safe HTTP 503 model-info response')

  const responses = JSON.stringify([health.body, summary.body, list.body, detail.body, features.body, model.body,
    missingParameter.body, malformedJson.body, unavailableModel.body])
  assert.doesNotMatch(responses, /mongodb\+srv|mongodb:\/\/|stack_frames|stack trace/i)
  assert.ok(!Object.prototype.hasOwnProperty.call(malformedJson.body, 'stack'))
  checks.push('sample API responses contain no MongoDB URI or returned stack trace')

  for (const check of checks) console.log(`PASS ${check}`)
}

main().catch((error) => {
  console.error(`System verification failed: ${String(error.message || 'assertion failed')}`)
  process.exitCode = 1
}).finally(async () => {
  if (apiServer) await new Promise((resolve) => apiServer.close(resolve))
  if (mlProcess && mlProcess.exitCode === null) mlProcess.kill()
})
