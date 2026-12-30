const { dashboardSummary } = require('../lib/projectData')

function getDashboardSummary(_req, res) {
  res.json({ status: 'ok', data: dashboardSummary() })
}

module.exports = { getDashboardSummary }
