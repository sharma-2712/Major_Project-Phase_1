function notFound(_req, res) {
  res.status(404).json({ status: 'error', error: { code: 'route_not_found', message: 'API route was not found.' } })
}

function errorHandler(error, _req, res, _next) {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ status: 'error', error: { code: 'invalid_json', message: 'Request body must be valid JSON.' } })
  }
  if (error.message === 'CORS_ORIGIN_FORBIDDEN') {
    return res.status(403).json({ status: 'error', error: { code: 'cors_origin_forbidden', message: 'Origin is not allowed.' } })
  }
  const status = Number.isInteger(error.statusCode) ? error.statusCode : 500
  if (status >= 500 && status !== 503) {
    const frames = String(error.stack || '').split('\n').slice(1, 4).map((frame) => frame.trim()).join(' | ')
    console.error(`[api_error] status=${status} type=${String(error.name || 'Error')} stack_frames=${frames}`)
  }
  const code = status === 503 ? 'service_unavailable' : 'internal_error'
  const message = status === 500 ? 'Internal server error.' : error.message
  return res.status(status).json({ status: 'error', error: { code, message } })
}

module.exports = { notFound, errorHandler }
