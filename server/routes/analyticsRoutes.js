const express = require('express');
const { getAnalytics } = require('../controllers/analyticsController');
const { validateAnalyticsQuery } = require('../middleware/validationMiddleware');

const router = express.Router();

router.get('/', validateAnalyticsQuery, getAnalytics);

module.exports = router;
