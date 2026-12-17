const Issue = require('../models/Issue');
const IssueActivity = require('../models/IssueActivity');
const { createHttpError } = require('../middleware/validationMiddleware');

/**
 * GET /api/issues/:id/activity
 * Return chronological activity timeline and comments for an issue.
 */
const getIssueActivity = async (req, res, next) => {
  try {
    const issueExists = await Issue.exists({ _id: req.params.id });
    if (!issueExists) {
      return next(createHttpError('Issue not found', 404));
    }

    const activities = await IssueActivity.find({ issue: req.params.id }).sort({
      createdAt: 1,
    });

    res.status(200).json({
      success: true,
      count: activities.length,
      data: activities,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/issues/:id/comments
 * Add a user comment to an issue's activity timeline.
 * Activity type and changes are server-controlled.
 */
const addIssueComment = async (req, res, next) => {
  try {
    const issueExists = await Issue.exists({ _id: req.params.id });
    if (!issueExists) {
      return next(createHttpError('Issue not found', 404));
    }

    const trimmedAuthor =
      typeof req.body.author === 'string' && req.body.author.trim().length > 0
        ? req.body.author.trim()
        : 'Engineering Team';

    const comment = await IssueActivity.create({
      issue: req.params.id,
      type: 'comment',
      author: trimmedAuthor,
      message: req.body.message.trim(),
      changes: [],
    });

    res.status(201).json({
      success: true,
      message: 'Comment added successfully',
      data: comment,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/issues/:id/comments/:commentId
 * Delete a comment belonging to the specified issue.
 */
const deleteIssueComment = async (req, res, next) => {
  try {
    const issueExists = await Issue.exists({ _id: req.params.id });
    if (!issueExists) {
      return next(createHttpError('Issue not found', 404));
    }

    const deleted = await IssueActivity.findOneAndDelete({
      _id: req.params.commentId,
      issue: req.params.id,
      type: 'comment',
    });

    if (!deleted) {
      return next(createHttpError('Comment not found', 404));
    }

    res.status(200).json({
      success: true,
      message: 'Comment deleted successfully',
      data: deleted,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getIssueActivity,
  addIssueComment,
  deleteIssueComment,
};
