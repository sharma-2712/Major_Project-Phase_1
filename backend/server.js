const path = require('node:path')
require('dotenv').config({ path: path.resolve(__dirname, '.env'), quiet: true })
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const morgan = require('morgan')
const { connectDatabase, databaseStatus } = require('./config/database')
const healthRoutes = require('./routes/health')
const dashboardRoutes = require('./routes/dashboard')
const recordingRoutes = require('./routes/recordings')
const analyzeRoutes = require('./routes/analyze')
const historyRoutes = require('./routes/history')
const hardwareRoutes = require('./routes/hardware')
const { getModelInfo } = require('./controllers/modelController')
const { notFound, errorHandler } = require('./middleware/errors')
const { startSerialReader } = require('./services/serialReader')
const { ensureHardwareBootIndex } = require('./services/hardwareBootIndex')
const HardwareSensorReading = require('./models/HardwareSensorReading')

const app = express()
const port = Number(process.env.PORT || 5000)
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map((value) => value.trim()).filter(Boolean)

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
  const error = new Error('CORS_ORIGIN_FORBIDDEN')
  return callback(error)
} }))
app.use(express.json({ limit: '32kb', strict: true }))
app.use(morgan('dev'))
app.use('/api/health', healthRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/recordings', recordingRoutes)
app.use('/api/analyze', analyzeRoutes)
app.use('/api/history', historyRoutes)
app.use('/api/hardware', hardwareRoutes)
app.get('/api/model/info', getModelInfo)
app.get('/', (_req, res) => res.json({ status: 'ok', service: 'motor-health-backend' }))
app.use(notFound)
app.use(errorHandler)

async function start() {
  const database = await connectDatabase()
  if (database.configured && !database.connected) console.error(`MongoDB unavailable: ${database.error}`)
  if (database.connected) {
    try {
      const indexState = await ensureHardwareBootIndex(HardwareSensorReading.collection)
      console.log(`Hardware telemetry boot-aware deduplication index=${indexState.bootIndexReady ? 'ready' : 'unavailable'}; legacy_index_removed=${indexState.legacyUniqueIndexRemoved}`)
    } catch (_error) {
      console.error('Hardware telemetry deduplication index migration failed; serial ingestion was not started.')
      throw new Error('Hardware telemetry index migration failed.')
    }
  }
  const serial = await startSerialReader()
  console.log(`USB serial reader=${serial.connection}; configured_port=${serial.configuredPort || 'unset'}; baud=${serial.baudRate}`)
  app.listen(port, '127.0.0.1', () => console.log(`Express API listening on http://127.0.0.1:${port}; database=${databaseStatus().connected ? 'connected' : 'unavailable'}`))
}

if (require.main === module) start()
module.exports = { app, start }
