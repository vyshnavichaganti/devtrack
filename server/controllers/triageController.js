const Project = require('../models/Project');
const { createHttpError } = require('../middleware/validationMiddleware');
const { analyzeIssueTriage } = require('../services/triageService');

/**
 * POST /api/triage/analyze
 * Analyze an issue title and description to produce deterministic,
 * explainable priority recommendations and similar existing issues.
 */
const analyzeTriage = async (req, res, next) => {
  try {
    const title = req.body.title.trim();
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const project = req.body.project || null;
    const excludeIssueId = req.body.excludeIssueId || null;

    if (project) {
      const projectExists = await Project.exists({ _id: project });
      if (!projectExists) {
        return next(createHttpError('Referenced project not found', 404));
      }
    }

    const result = await analyzeIssueTriage({
      title,
      description,
      project,
      excludeIssueId,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { analyzeTriage };
