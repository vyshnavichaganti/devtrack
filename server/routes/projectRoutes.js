const express = require('express');
const {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
} = require('../controllers/projectController');
const {
  validateObjectId,
  validateProjectPayload,
} = require('../middleware/validationMiddleware');

const router = express.Router();

router.get('/', getProjects);
router.get('/:id', validateObjectId('id'), getProjectById);
router.post('/', validateProjectPayload(false), createProject);
router.put('/:id', validateObjectId('id'), validateProjectPayload(true), updateProject);
router.delete('/:id', validateObjectId('id'), deleteProject);

module.exports = router;
