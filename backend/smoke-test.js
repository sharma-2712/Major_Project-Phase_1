const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const path = require('node:path')

const projectRoot = path.resolve(__dirname, '..')
const python = path.join(projectRoot, '.venv', 'Scripts', 'python.exe')
const recordingId = 'MOTOR-DC_2020_12_02_17_25_04_Analogico'

async function waitForMl(baseUrl, child) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`ML service exited: ${child.stderrText}`)
    try {
      const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(700) })
      if (response.ok) return
    } catch (_error) { /* wait while Uvicorn starts */ }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  throw new Error(`ML service did not start. ${child.stderrText}`)
}

async function main() {
  delete process.env.MONGODB_URI
  const mlPort = Number(process.env.SMOKE_ML_PORT || 18000)
  if (!Number.isInteger(mlPort) || mlPort < 1024 || mlPort > 65535) throw new Error('SMOKE_ML_PORT must be a valid unprivileged TCP port.')
  process.env.ML_SERVICE_URL = `http://127.0.0.1:${mlPort}`
  const ml = spawn(python, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(mlPort)], {
    cwd: path.join(projectRoot, 'ml-service'), windowsHide: true,
  })
  ml.stderrText = ''
  ml.stderr.on('data', (chunk) => { ml.stderrText += chunk.toString() })
  const { app } = require('./server')
  let server
  try {
    await waitForMl(process.env.ML_SERVICE_URL, ml)
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject) })
    const base = `http://127.0.0.1:${server.address().port}/api`

    const health = await (await fetch(`${base}/health`)).json()
    assert.equal(health.mlService.model_loaded, true)
    assert.equal(health.database.connected, false)

    const summary = await (await fetch(`${base}/dashboard/summary`)).json()
    assert.equal(summary.data.dataset.totalRecordings, 377)
    assert.equal(summary.data.stageComparison.length, 4)

    const list = await (await fetch(`${base}/recordings?limit=1`)).json()
    assert.equal(list.data.length, 1)
    const detail = await (await fetch(`${base}/recordings/${recordingId}`)).json()
    assert.equal(detail.data.recordingId, recordingId)
    assert.equal(detail.data.windowCount, 3)
    const features = await (await fetch(`${base}/recordings/${recordingId}/features`)).json()
    assert.equal(features.data.windows.length, 3)

    const model = await (await fetch(`${base}/model/info`)).json()
    assert.equal(model.data.n_features, 23)
    assert.equal(model.data.n_estimators, 1000)
    assert.equal(model.data.spearman_score_rank_vs_2000_trees, 0.9952133580705009)

    const analyze = await fetch(`${base}/analyze`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ recordingId }) })
    assert.equal(analyze.status, 503, 'new analyses require MongoDB persistence')
    const unavailableHistory = await fetch(`${base}/history`)
    assert.equal(unavailableHistory.status, 503, 'persisted history requires MongoDB')
    assert.equal((await unavailableHistory.json()).error.code, 'service_unavailable')
    const badStage = await fetch(`${base}/recordings?stage=XX`)
    assert.equal(badStage.status, 400)

    console.log('PASS Express health reaches the ML model service and reports database state')
    console.log('PASS dashboard summary, recording list/detail, Phase 2 features, and ML model info return project data')
    console.log('PASS request validation and MongoDB-required analysis persistence behavior')
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve))
    ml.kill()
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
