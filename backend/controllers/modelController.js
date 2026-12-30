async function getModelInfo(_req, res, next) {
  try {
    const base = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000'
    const response = await fetch(`${base}/model/info`, { signal: AbortSignal.timeout(5000) })
    const body = await response.json()
    if (!response.ok) {
      const error = new Error('ML model information is unavailable.')
      error.statusCode = response.status === 503 ? 503 : 502
      return next(error)
    }
    return res.json({ status: 'ok', data: body })
  } catch (_error) {
    const error = new Error('ML service is unavailable.')
    error.statusCode = 503
    return next(error)
  }
}

module.exports = { getModelInfo }
