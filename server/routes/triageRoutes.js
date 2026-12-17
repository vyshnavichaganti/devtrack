const express = require('express');
const { analyzeTriage } = require('../controllers/triageController');
const { validateTriagePayload } = require('../middleware/validationMiddleware');

const router = express.Router();

router.post('/analyze', validateTriagePayload, analyzeTriage);

module.exports = router;
