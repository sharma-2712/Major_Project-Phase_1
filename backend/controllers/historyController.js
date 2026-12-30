const MonitoringHistory = require('../models/MonitoringHistory')
const { databaseStatus } = require('../config/database')

async function getHistory(req, res, next) {
  if (!databaseStatus().connected) {
    const error = new Error('MongoDB is not connected; persisted analysis history is unavailable.')
    error.statusCode = 503
    return next(error)
  }
  try {
    const page = Number(req.query.page || 1)
    const limit = Number(req.query.limit || 50)
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ status: 'error', error: { code: 'invalid_pagination', message: 'page must be positive and limit must be 1–100.' } })
    }
    const [items, total] = await Promise.all([
      MonitoringHistory.find().sort({ timestamp: -1, updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      MonitoringHistory.countDocuments(),
    ])
    return res.json({ status: 'ok', data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
  } catch (error) { return next(error) }
}

module.exports = { getHistory }
