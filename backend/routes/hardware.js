const express = require('express')
const { getHardwareStatus, getHardwareLatest, getHardwareHistory, getHardwareAnomalyModelInfo, getHardwareAnomalyLatest } = require('../controllers/hardwareController')

const router = express.Router()
router.get('/status', getHardwareStatus)
router.get('/latest', getHardwareLatest)
router.get('/history', getHardwareHistory)
router.get('/anomaly/model-info', getHardwareAnomalyModelInfo)
router.get('/anomaly/latest', getHardwareAnomalyLatest)

module.exports = router
