const express = require('express')
const { analyzeRecording } = require('../controllers/analyzeController')
const { validateRecordingId } = require('../middleware/validation')

const router = express.Router()
router.post('/', validateRecordingId, analyzeRecording)
module.exports = router
