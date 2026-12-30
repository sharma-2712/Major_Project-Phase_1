const express = require('express')
const { getRecordingById, getRecordingFeaturesById, getRecordings } = require('../controllers/recordingsController')
const { validateRecordingId, validateRecordingQuery } = require('../middleware/validation')

const router = express.Router()
router.get('/', validateRecordingQuery, getRecordings)
router.get('/:id/features', validateRecordingId, getRecordingFeaturesById)
router.get('/:id', validateRecordingId, getRecordingById)
module.exports = router
