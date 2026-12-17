const express = require('express');
const {
  getHealthStatus,
  getReadinessStatus,
} = require('../controllers/healthController');

const router = express.Router();

router.get('/', getHealthStatus);
router.get('/ready', getReadinessStatus);

module.exports = router;
