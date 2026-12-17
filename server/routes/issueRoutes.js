const express = require('express');
const {
  getIssues,
  getIssueById,
  getIssueByKey,
  checkDuplicateIssues,
  createIssue,
  updateIssue,
  deleteIssue,
  addDevelopmentLink,
  updateDevelopmentLink,
  deleteDevelopmentLink,
} = require('../controllers/issueController');
const {
  getIssueActivity,
  addIssueComment,
  deleteIssueComment,
} = require('../controllers/activityController');
const {
  validateObjectId,
  validateIssuePayload,
  validateIssueQuery,
  validateDuplicateCheckPayload,
  validateDevelopmentLinkPayload,
  validateCommentPayload,
} = require('../middleware/validationMiddleware');

const router = express.Router();

router.get('/', validateIssueQuery, getIssues);
router.post('/duplicates', validateDuplicateCheckPayload, checkDuplicateIssues);
router.get('/key/:issueKey', getIssueByKey);
router.get('/:id', validateObjectId('id'), getIssueById);
router.post('/', validateIssuePayload(false), createIssue);
router.put('/:id', validateObjectId('id'), validateIssuePayload(true), updateIssue);
router.delete('/:id', validateObjectId('id'), deleteIssue);

router.post(
  '/:id/links',
  validateObjectId('id'),
  validateDevelopmentLinkPayload(false),
  addDevelopmentLink
);
router.put(
  '/:id/links/:linkId',
  validateObjectId('id'),
  validateObjectId('linkId'),
  validateDevelopmentLinkPayload(true),
  updateDevelopmentLink
);
router.delete(
  '/:id/links/:linkId',
  validateObjectId('id'),
  validateObjectId('linkId'),
  deleteDevelopmentLink
);

router.get('/:id/activity', validateObjectId('id'), getIssueActivity);
router.post(
  '/:id/comments',
  validateObjectId('id'),
  validateCommentPayload,
  addIssueComment
);
router.delete(
  '/:id/comments/:commentId',
  validateObjectId('id'),
  validateObjectId('commentId'),
  deleteIssueComment
);

module.exports = router;
