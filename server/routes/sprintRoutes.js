const express = require('express');
const {
  getSprints,
  getSprintById,
  createSprint,
  updateSprint,
  deleteSprint,
} = require('../controllers/sprintController');
const {
  validateObjectId,
  validateSprintPayload,
  validateSprintQuery,
} = require('../middleware/validationMiddleware');

const router = express.Router();

router.get('/', validateSprintQuery, getSprints);
router.get('/:id', validateObjectId('id'), getSprintById);
router.post('/', validateSprintPayload(false), createSprint);
router.put('/:id', validateObjectId('id'), validateSprintPayload(true), updateSprint);
router.delete('/:id', validateObjectId('id'), deleteSprint);

module.exports = router;
