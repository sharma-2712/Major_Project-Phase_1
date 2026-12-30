import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const frontendRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const projectRoot = path.resolve(frontendRoot, '..')
const python = path.join(projectRoot, '.venv', 'Scripts', 'python.exe')
const backendRequire = createRequire(path.join(projectRoot, 'backend', 'package.json'))

async function freePort() {
  const server = net.createServer()
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}

async function waitForMl(url, child) {
  for (let attempt = 0; attempt < 35; attempt += 1) {
    if (child.exitCode !== null) throw new Error('FastAPI child process exited before becoming healthy.')
    try {
      const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(700) })
      if (response.ok) return
    } catch (_error) { /* wait during startup */ }
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  throw new Error('FastAPI did not become healthy in time.')
}

const mlPort = await freePort()
const mlUrl = `http://127.0.0.1:${mlPort}`
process.env.ML_SERVICE_URL = mlUrl
delete process.env.MONGODB_URI
const ml = spawn(python, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(mlPort)], {
  cwd: path.join(projectRoot, 'ml-service'), windowsHide: true,
})
let expressServer
let vite
try {
  await waitForMl(mlUrl, ml)
  const { app } = backendRequire('./server.js')
  expressServer = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => { expressServer.once('listening', resolve); expressServer.once('error', reject) })
  process.env.VITE_API_BASE_URL = `http://127.0.0.1:${expressServer.address().port}/api`
  vite = await createServer({ configFile: path.join(frontendRoot, 'vite.config.js'), server: { middlewareMode: true }, appType: 'custom' })
  const { api } = await vite.ssrLoadModule('/src/api/client.js')
  const hardwareApi = await vite.ssrLoadModule('/src/api/hardware.js')
  assert.equal(api.defaults.baseURL, process.env.VITE_API_BASE_URL)

  const [summaryResponse, modelResponse, listResponse, healthResponse] = await Promise.all([
    api.get('/dashboard/summary'), api.get('/model/info'), api.get('/recordings?limit=2'), api.get('/health'),
  ])
  assert.equal(summaryResponse.data.data.dataset.totalRecordings, 377)
  assert.equal(modelResponse.data.data.n_features, 23)
  assert.equal(modelResponse.data.data.n_estimators, 1000)
  assert.equal(listResponse.data.data.length, 2)
  assert.equal(healthResponse.data.mlService.model_loaded, true)
  assert.equal(healthResponse.data.database.connected, false)

  const hardwareStatus = await hardwareApi.fetchHardwareStatus()
  assert.equal(hardwareStatus.status, 'ok')
  assert.equal(typeof hardwareStatus.data.serial.connection, 'string')
  assert.equal(typeof hardwareStatus.data.serial.baudRate, 'number')
  assert.equal(typeof hardwareStatus.data.database.connected, 'boolean')
  const hardwareModelInfo = await hardwareApi.fetchHardwareAnomalyModelInfo()
  assert.equal(hardwareModelInfo.status, 'not_ready')
  assert.equal(hardwareModelInfo.data.available, false)
  assert.equal(hardwareModelInfo.data.reason, 'hardware_reference_not_calibrated')
  let latestHardwareStatus = null
  try { await hardwareApi.fetchLatestHardwareReading() } catch (error) { latestHardwareStatus = error.response?.status }
  assert.equal(latestHardwareStatus, 503, 'latest hardware should report unavailable while the isolated test has no Atlas connection')
  let hardwareAnomalyStatus = null
  try { await hardwareApi.fetchLatestHardwareAnomaly() } catch (error) { hardwareAnomalyStatus = error.response?.status }
  assert.equal(hardwareAnomalyStatus, 503, 'hardware anomaly should not fabricate a result while the isolated test has no Atlas connection')
  let hardwareHistoryStatus = null
  try { await hardwareApi.fetchHardwareHistory({ limit: 5 }) } catch (error) { hardwareHistoryStatus = error.response?.status }
  assert.equal(hardwareHistoryStatus, 503, 'hardware history should report unavailable while the isolated test has no Atlas connection')

  const allowedOrigin = await fetch(`${process.env.VITE_API_BASE_URL}/dashboard/summary`, { headers: { Origin: 'http://localhost:5173' } })
  assert.equal(allowedOrigin.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  const blockedOrigin = await fetch(`${process.env.VITE_API_BASE_URL}/dashboard/summary`, { headers: { Origin: 'http://unapproved.example' } })
  assert.equal(blockedOrigin.status, 403)

  let analyzeStatus = null
  try { await api.post('/analyze', { recordingId: listResponse.data.data[0].recordingId }) } catch (error) { analyzeStatus = error.response?.status }
  assert.equal(analyzeStatus, 503, 'analysis persistence should be blocked until MongoDB is connected')
  console.log('PASS frontend Axios client -> Express -> FastAPI model info and health')
  console.log('PASS frontend Axios client receives actual dataset summary and recording list')
  console.log('PASS frontend hardware API client reads USB/Atlas status and reports missing live reference without fabricated inference')
  console.log('PASS analysis endpoint reports MongoDB persistence requirement')
} finally {
  if (vite) await vite.close()
  if (expressServer) await new Promise((resolve) => expressServer.close(resolve))
  ml.kill()
}
