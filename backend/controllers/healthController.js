const { databaseStatus } = require('../config/database')

async function getHealth(_req, res) {
  let mlService = { reachable: false }
  try {
    const response = await fetch(`${process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000'}/health`, { signal: AbortSignal.timeout(2000) })
    if (response.ok) mlService = { reachable: true, ...(await response.json()) }
  } catch (_error) { /* return a useful degraded health response */ }
  const database = databaseStatus()
  const status = mlService.reachable && (!database.configured || database.connected) ? 'ok' : 'degraded'
  res.json({ status, service: 'express-api', database, mlService })
}

module.exports = { getHealth }
