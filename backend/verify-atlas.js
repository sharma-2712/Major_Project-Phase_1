const mongoose = require('mongoose')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { spawn } = require('node:child_process')
const net = require('node:net')
const { connectDatabase, databaseStatus } = require('./config/database')
const Recording = require('./models/Recording')
const AnalysisResult = require('./models/AnalysisResult')
const MonitoringHistory = require('./models/MonitoringHistory')

const recordingId = process.env.ATLAS_VERIFY_RECORDING_ID || 'MOTOR-DC_2020_12_02_17_25_04_Analogico'
let server
let vite
let mlProcess

async function findFreePort() {
  const socket = net.createServer()
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  return port
}

async function startMlForVerification() {
  const port = await findFreePort()
  const root = path.resolve(__dirname, '..')
  const python = path.join(root, '.venv', 'Scripts', 'python.exe')
  const childEnv = { ...process.env }
  delete childEnv.MONGODB_URI
  delete childEnv.MONGODB_DB_NAME
  const child = spawn(python, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: path.join(root, 'ml-service'), env: childEnv, windowsHide: true, stdio: 'ignore',
  })
  const url = `http://127.0.0.1:${port}`
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Local ML service did not start for verification.')
    try {
      const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(700) })
      if (response.ok) {
        const health = await response.json()
        if (!health.model_loaded) throw new Error('Local ML service started without loading the saved model.')
        return { child, url }
      }
    } catch (error) {
      if (error.message === 'Local ML service started without loading the saved model.') throw error
    }
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  child.kill()
  throw new Error('Local ML service did not become healthy for verification.')
}

async function main() {
  const connection = await connectDatabase()
  if (!connection.configured) throw new Error('backend/.env is missing MONGODB_URI.')
  if (!connection.connected || !connection.pingOk) throw new Error(connection.error || 'MongoDB Atlas ping failed.')

  await Promise.all([Recording.init(), AnalysisResult.init(), MonitoringHistory.init()])
  const actualCollections = (await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name)
  const expectedCollections = [Recording.collection.name, AnalysisResult.collection.name, MonitoringHistory.collection.name]
  const collections = expectedCollections.filter((name) => actualCollections.includes(name))
  if (collections.length !== expectedCollections.length) throw new Error('One or more required Mongoose collections are missing after index initialization.')

  const localMl = await startMlForVerification()
  mlProcess = localMl.child
  process.env.ML_SERVICE_URL = localMl.url
  const { app } = require('./server')
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject) })
  const api = `http://127.0.0.1:${server.address().port}/api`
  const frontendRoot = path.resolve(__dirname, '../frontend')
  process.env.VITE_API_BASE_URL = api
  const viteEntry = require.resolve('vite', { paths: [frontendRoot] })
  const { createServer } = await import(pathToFileURL(viteEntry).href)
  vite = await createServer({ root: frontendRoot, configFile: path.join(frontendRoot, 'vite.config.js'), server: { middlewareMode: true }, appType: 'custom' })
  const { api: frontendApi } = await vite.ssrLoadModule('/src/api/client.js')

  const firstResponse = await fetch(`${api}/analyze`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ recordingId }), signal: AbortSignal.timeout(120000),
  })
  const first = await firstResponse.json()
  if (![200, 201].includes(firstResponse.status) || first.status !== 'ok' || !first.data?._id) {
    throw new Error(`First /api/analyze request did not report persistence success (HTTP ${firstResponse.status}).`)
  }

  const secondResponse = await fetch(`${api}/analyze`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ recordingId }), signal: AbortSignal.timeout(120000),
  })
  const second = await secondResponse.json()
  if (secondResponse.status !== 200 || second.status !== 'ok' || second.data?._id !== first.data._id || second.deduplicated !== true) {
    throw new Error(`Repeated /api/analyze request was not reported as an idempotent upsert (HTTP ${secondResponse.status}).`)
  }

  const identity = { recordingId, modelVersion: first.data.modelVersion }
  const [storedRecording, storedAnalysis, storedHistory] = await Promise.all([
    Recording.findOne({ recordingId }).lean(),
    AnalysisResult.findOne(identity).lean(),
    MonitoringHistory.findOne(identity).lean(),
  ])
  if (!storedRecording || storedRecording.experimentalStage !== first.data.experimentalStage) {
    throw new Error('Persisted recording metadata does not match the analyzed dataset recording.')
  }
  if (!storedAnalysis || storedAnalysis.recordingId !== recordingId || storedAnalysis.modelVersion !== first.data.modelVersion ||
      !Number.isFinite(storedAnalysis.anomalyScore) || storedAnalysis.windowCount !== first.data.windowCount) {
    throw new Error('Persisted analysis is missing or does not match the analyzed recording/model result.')
  }
  if (!storedHistory || storedHistory.recordingId !== recordingId || storedHistory.modelVersion !== first.data.modelVersion ||
      storedHistory.anomalyScore !== storedAnalysis.anomalyScore || storedHistory.warningLevel !== storedAnalysis.warningLevel) {
    throw new Error('Persisted history is not linked to the same recording and model result.')
  }
  const recordingCount = await Recording.countDocuments({ recordingId })
  const analysisCount = await AnalysisResult.countDocuments(identity)
  const historyCount = await MonitoringHistory.countDocuments(identity)
  if (recordingCount !== 1 || analysisCount !== 1 || historyCount !== 1) throw new Error('Idempotency check failed: expected one recording, analysis, and history row per recording/model version.')
  let historyPage = 1
  let matchingHistoryItem = null
  let historyPageCount = 0
  do {
    const historyResponse = await frontendApi.get(`/history?page=${historyPage}&limit=100`)
    const history = historyResponse.data
    if (history.status !== 'ok' || !Array.isArray(history.data)) throw new Error('GET /api/history returned an invalid response.')
    matchingHistoryItem = history.data.find((item) => item.recordingId === recordingId && item.modelVersion === first.data.modelVersion) || null
    historyPageCount = history.pagination?.pages || 0
    historyPage += 1
  } while (!matchingHistoryItem && historyPage <= historyPageCount)
  if (!matchingHistoryItem) {
    throw new Error('Frontend Axios GET /api/history did not return the persisted analysis.')
  }

  const finalStatus = databaseStatus()
  console.log(`Atlas ping: ${finalStatus.pingOk ? 'passed' : 'failed'}`)
  console.log(`Database: ${finalStatus.databaseName}`)
  console.log(`Collections verified: ${collections.join(', ')}`)
  console.log(`POST /api/analyze: first HTTP ${firstResponse.status}; repeat HTTP ${secondResponse.status}; deduplicated=${second.deduplicated}`)
  console.log(`Persistence counts for tested recording/model: Recording=${recordingCount}; AnalysisResult=${analysisCount}; MonitoringHistory=${historyCount}`)
  console.log('Recording stage, finite analysis score/window count, and linked history identity verified')
  console.log('Frontend Axios GET /api/history: HTTP 200; matching persisted item present')
}

main().catch((error) => {
  // The connection layer returns sanitized errors and never includes a URI.
  console.error(`Atlas verification failed: ${error.message}`)
  process.exitCode = 1
}).finally(async () => {
  if (vite) await vite.close()
  if (server) await new Promise((resolve) => server.close(resolve))
  if (mlProcess && mlProcess.exitCode === null) mlProcess.kill()
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
})
