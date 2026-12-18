const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Sprint = require('../models/Sprint');
const { SLA_STATUSES } = require('../services/slaService');
const {
  DEVELOPMENT_LINK_TYPES,
  DEVELOPMENT_LINK_STATUSES,
  DEVELOPMENT_LINK_FIELDS,
  MAX_DEVELOPMENT_LINKS,
  validateAndNormalizeGithubUrl,
} = require('../services/githubLinkService');

/**
 * Create an Error object with an HTTP statusCode and optional field-level errors.
 */
const createHttpError = (message, statusCode = 400, errors = null) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (errors && errors.length > 0) {
    error.errors = errors;
  }
  return error;
};

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isValidObjectId = (value) =>
  typeof value === 'string' &&
  /^[0-9a-fA-F]{24}$/.test(value) &&
  mongoose.Types.ObjectId.isValid(value);

const validateStringField = (errors, value, fieldName, { min = 0, max = 1000 } = {}) => {
  if (typeof value !== 'string') {
    errors.push(`${fieldName} must be a string`);
    return;
  }
  const trimmed = value.trim();
  if (min > 0 && trimmed.length < min) {
    errors.push(`${fieldName} must be at least ${min} characters`);
  }
  if (trimmed.length > max) {
    errors.push(`${fieldName} cannot exceed ${max} characters`);
  }
};

const validateEnumField = (errors, value, fieldName, allowedValues) => {
  if (typeof value !== 'string' || !allowedValues.includes(value)) {
    errors.push(`${fieldName} must be one of: ${allowedValues.join(', ')}`);
  }
};

/**
 * Middleware factory to validate a MongoDB ObjectId route parameter.
 */
const validateObjectId = (paramName = 'id') => (req, res, next) => {
  const value = req.params[paramName];
  if (!isValidObjectId(value)) {
    return next(createHttpError(`Invalid ${paramName} format`, 400));
  }
  next();
};

/**
 * Middleware factory to validate Project create (POST) and update (PUT) payloads.
 */
const validateProjectPayload = (isUpdate = false) => (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createHttpError('Request body must be a JSON object', 400));
  }

  const { name, description } = req.body;
  const errors = [];

  if (!isUpdate && name === undefined) {
    errors.push('Project name is required');
  }

  if (isUpdate && name === undefined && description === undefined) {
    errors.push('At least one field (name or description) must be provided for update');
  }

  if (name !== undefined) {
    validateStringField(errors, name, 'Project name', { min: 2, max: 100 });
  }

  if (description !== undefined) {
    validateStringField(errors, description, 'Project description', { min: 0, max: 1000 });
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

const validateSingleDevelopmentLink = (errors, link, isUpdate = false, indexPrefix = '') => {
  if (!isPlainObject(link)) {
    errors.push(`${indexPrefix}Development link must be a JSON object`);
    return;
  }

  for (const key of Object.keys(link)) {
    if (!DEVELOPMENT_LINK_FIELDS.includes(key)) {
      errors.push(`${indexPrefix}Unexpected development link property: ${key}`);
    }
  }

  if (!isUpdate) {
    if (link.type === undefined) {
      errors.push(`${indexPrefix}Development link type is required`);
    }
    if (link.url === undefined) {
      errors.push(`${indexPrefix}GitHub URL is required`);
    }
  } else {
    const hasField = DEVELOPMENT_LINK_FIELDS.some((k) => link[k] !== undefined);
    if (!hasField) {
      errors.push(
        `${indexPrefix}At least one field (type, url, title, reference, or status) must be provided`
      );
    }
  }

  if (link.type !== undefined) {
    validateEnumField(errors, link.type, `${indexPrefix}Development link type`, DEVELOPMENT_LINK_TYPES);
  }

  if (link.url !== undefined) {
    if (link.type === undefined || DEVELOPMENT_LINK_TYPES.includes(link.type)) {
      if (link.type !== undefined) {
        const urlCheck = validateAndNormalizeGithubUrl(link.url, link.type);
        if (!urlCheck.valid) {
          errors.push(`${indexPrefix}${urlCheck.error}`);
        }
      } else {
        // On partial update with url only, allow either valid PR or valid commit GitHub URL
        const prCheck = validateAndNormalizeGithubUrl(link.url, 'pull_request');
        const commitCheck = validateAndNormalizeGithubUrl(link.url, 'commit');
        if (!prCheck.valid && !commitCheck.valid) {
          errors.push(`${indexPrefix}${prCheck.error}`);
        }
      }
    }
  }

  if (link.title !== undefined) {
    validateStringField(errors, link.title, `${indexPrefix}Link title`, { min: 0, max: 200 });
  }

  if (link.reference !== undefined) {
    validateStringField(errors, link.reference, `${indexPrefix}Link reference`, { min: 0, max: 64 });
  }

  if (link.status !== undefined) {
    validateEnumField(
      errors,
      link.status,
      `${indexPrefix}Link status`,
      DEVELOPMENT_LINK_STATUSES
    );
  }
};

/**
 * Middleware factory to validate adding or updating a single development link.
 */
const validateDevelopmentLinkPayload = (isUpdate = false) => (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createHttpError('Request body must be a JSON object', 400));
  }

  const errors = [];
  validateSingleDevelopmentLink(errors, req.body, isUpdate);

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Middleware factory to validate Issue create (POST) and update (PUT) payloads.
 */
const validateIssuePayload = (isUpdate = false) => (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createHttpError('Request body must be a JSON object', 400));
  }

  const {
    title,
    description,
    status,
    priority,
    assignee,
    project,
    dueDate,
    sprint,
    storyPoints,
    stepsToReproduce,
    expectedBehavior,
    actualBehavior,
    environment,
    developmentLinks,
  } = req.body;
  const errors = [];

  if (!isUpdate) {
    if (title === undefined) {
      errors.push('Issue title is required');
    }
    if (project === undefined) {
      errors.push('Project reference is required');
    }
  } else {
    const hasUpdatableField = [
      title,
      description,
      status,
      priority,
      assignee,
      project,
      dueDate,
      sprint,
      storyPoints,
      stepsToReproduce,
      expectedBehavior,
      actualBehavior,
      environment,
      developmentLinks,
    ].some((field) => field !== undefined);
    if (!hasUpdatableField) {
      errors.push(
        'At least one updatable field (title, description, status, priority, assignee, project, dueDate, sprint, storyPoints, or bug report fields) must be provided for update'
      );
    }
  }

  if (title !== undefined) {
    validateStringField(errors, title, 'Issue title', { min: 2, max: 200 });
  }

  if (description !== undefined) {
    validateStringField(errors, description, 'Issue description', { min: 0, max: 2000 });
  }

  if (status !== undefined) {
    validateEnumField(errors, status, 'Status', Issue.STATUSES);
  }

  if (priority !== undefined) {
    validateEnumField(errors, priority, 'Priority', Issue.PRIORITIES);
  }

  if (assignee !== undefined) {
    validateStringField(errors, assignee, 'Assignee', { min: 0, max: 100 });
  }

  if (project !== undefined && !isValidObjectId(project)) {
    errors.push('Project must be a valid MongoDB ObjectId');
  }

  if (dueDate !== undefined && dueDate !== null && dueDate !== '') {
    if (typeof dueDate !== 'string' || Number.isNaN(new Date(dueDate).getTime())) {
      errors.push('Due date must be a valid ISO date');
    }
  }

  if (sprint !== undefined && sprint !== null && sprint !== '' && !isValidObjectId(sprint)) {
    errors.push('Sprint must be a valid MongoDB ObjectId');
  }

  if (storyPoints !== undefined && storyPoints !== null && storyPoints !== '') {
    const validType = typeof storyPoints === 'number' || typeof storyPoints === 'string';
    const parsed = Number(storyPoints);
    if (!validType || !Number.isInteger(parsed) || parsed < 1 || parsed > 21) {
      errors.push('Story points must be an integer between 1 and 21');
    }
  }

  if (stepsToReproduce !== undefined) {
    validateStringField(errors, stepsToReproduce, 'Steps to reproduce', {
      min: 0,
      max: 3000,
    });
  }

  if (expectedBehavior !== undefined) {
    validateStringField(errors, expectedBehavior, 'Expected behavior', {
      min: 0,
      max: 2000,
    });
  }

  if (actualBehavior !== undefined) {
    validateStringField(errors, actualBehavior, 'Actual behavior', {
      min: 0,
      max: 2000,
    });
  }

  if (environment !== undefined) {
    if (!isPlainObject(environment)) {
      errors.push('Environment must be a JSON object');
    } else {
      const envLimits = {
        browser: { label: 'Browser', max: 100 },
        operatingSystem: { label: 'Operating system', max: 100 },
        device: { label: 'Device', max: 100 },
        appVersion: { label: 'App version', max: 50 },
      };

      for (const key of Object.keys(environment)) {
        if (!Issue.ENVIRONMENT_FIELDS.includes(key)) {
          errors.push(`Unexpected environment property: ${key}`);
        }
      }

      for (const [key, cfg] of Object.entries(envLimits)) {
        if (environment[key] !== undefined) {
          validateStringField(errors, environment[key], cfg.label, {
            min: 0,
            max: cfg.max,
          });
        }
      }
    }
  }

  if (developmentLinks !== undefined) {
    if (!Array.isArray(developmentLinks)) {
      errors.push('Development links must be an array');
    } else if (developmentLinks.length > MAX_DEVELOPMENT_LINKS) {
      errors.push(
        `Cannot attach more than ${MAX_DEVELOPMENT_LINKS} development links per issue`
      );
    } else {
      const seenUrls = new Set();
      developmentLinks.forEach((link, idx) => {
        const prevCount = errors.length;
        validateSingleDevelopmentLink(errors, link, false, `Link #${idx + 1}: `);
        if (errors.length === prevCount) {
          const check = validateAndNormalizeGithubUrl(link.url, link.type);
          if (check.valid) {
            if (seenUrls.has(check.normalizedUrl)) {
              errors.push(`Duplicate GitHub URL in developmentLinks: ${check.normalizedUrl}`);
            }
            seenUrls.add(check.normalizedUrl);
          }
        }
      });
    }
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Validate query parameters on GET /api/issues (filters and pagination).
 */
const validateIssueQuery = (req, res, next) => {
  const { status, priority, project, sprint, slaStatus, search, page, limit } = req.query;
  const errors = [];

  if (status !== undefined && status !== '') {
    validateEnumField(errors, status, 'Status filter', Issue.STATUSES);
  }

  if (priority !== undefined && priority !== '') {
    validateEnumField(errors, priority, 'Priority filter', Issue.PRIORITIES);
  }

  if (slaStatus !== undefined && slaStatus !== '') {
    validateEnumField(errors, slaStatus, 'SLA status filter', SLA_STATUSES);
  }

  if (project !== undefined && project !== '' && !isValidObjectId(project)) {
    errors.push('Project filter must be a valid MongoDB ObjectId');
  }

  if (
    sprint !== undefined &&
    sprint !== '' &&
    sprint !== 'unassigned' &&
    !isValidObjectId(sprint)
  ) {
    errors.push('Sprint filter must be a valid MongoDB ObjectId or "unassigned"');
  }

  if (search !== undefined) {
    if (typeof search !== 'string') {
      errors.push('Search query must be a string');
    } else if (search.trim().length > 200) {
      errors.push('Search query cannot exceed 200 characters');
    }
  }

  if (page !== undefined && page !== '') {
    if (typeof page !== 'string' || !/^\d+$/.test(page) || Number(page) < 1) {
      errors.push('Page must be a positive integer');
    }
  }

  if (limit !== undefined && limit !== '') {
    if (
      typeof limit !== 'string' ||
      !/^\d+$/.test(limit) ||
      Number(limit) < 1 ||
      Number(limit) > 100
    ) {
      errors.push('Limit must be an integer between 1 and 100');
    }
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Validate comment payload for POST /api/issues/:id/comments.
 * Ignores any client-supplied activity type or change records.
 */
const validateCommentPayload = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createHttpError('Request body must be a JSON object', 400));
  }

  const { message, author } = req.body;
  const errors = [];

  if (message === undefined) {
    errors.push('Comment message is required');
  } else {
    validateStringField(errors, message, 'Comment message', { min: 1, max: 2000 });
  }

  if (author !== undefined) {
    validateStringField(errors, author, 'Author', { min: 0, max: 100 });
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Middleware factory to validate Sprint create (POST) and update (PUT) payloads.
 */
const validateSprintPayload = (isUpdate = false) => (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createHttpError('Request body must be a JSON object', 400));
  }

  const { name, goal, project, status, startDate, endDate } = req.body;
  const errors = [];

  if (!isUpdate) {
    if (name === undefined) errors.push('Sprint name is required');
    if (project === undefined) errors.push('Project reference is required');
    if (startDate === undefined) errors.push('Start date is required');
    if (endDate === undefined) errors.push('End date is required');
  } else {
    const hasUpdatable = [name, goal, project, status, startDate, endDate].some(
      (field) => field !== undefined
    );
    if (!hasUpdatable) {
      errors.push(
        'At least one field (name, goal, project, status, startDate, or endDate) must be provided for update'
      );
    }
  }

  if (name !== undefined) {
    validateStringField(errors, name, 'Sprint name', { min: 2, max: 100 });
  }

  if (goal !== undefined) {
    validateStringField(errors, goal, 'Sprint goal', { min: 0, max: 500 });
  }

  if (project !== undefined && !isValidObjectId(project)) {
    errors.push('Project must be a valid MongoDB ObjectId');
  }

  if (status !== undefined) {
    validateEnumField(errors, status, 'Sprint status', Sprint.STATUSES);
  }

  const parseValidDate = (value, label) => {
    if (typeof value !== 'string' || Number.isNaN(new Date(value).getTime())) {
      errors.push(`${label} must be a valid ISO date`);
      return null;
    }
    return new Date(value);
  };

  const parsedStart = startDate !== undefined ? parseValidDate(startDate, 'Start date') : null;
  const parsedEnd = endDate !== undefined ? parseValidDate(endDate, 'End date') : null;

  if (parsedStart && parsedEnd && parsedEnd <= parsedStart) {
    errors.push('End date must be after start date');
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Validate query parameters on GET /api/sprints.
 */
const validateSprintQuery = (req, res, next) => {
  const { project, status } = req.query;
  const errors = [];

  if (project !== undefined && project !== '' && !isValidObjectId(project)) {
    errors.push('Project filter must be a valid MongoDB ObjectId');
  }

  if (status !== undefined && status !== '') {
    validateEnumField(errors, status, 'Sprint status filter', Sprint.STATUSES);
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Validate payload for POST /api/issues/duplicates.
 * Allows empty strings so live input clearing resolves cleanly while rejecting malformed types.
 */
const validateDuplicateCheckPayload = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createHttpError('Request body must be a JSON object', 400));
  }

  const { title, description, project, excludeIssueId, limit } = req.body;
  const errors = [];

  if (title === undefined && description === undefined) {
    errors.push('Title or description field is required to check duplicates');
  }

  if (title !== undefined) {
    validateStringField(errors, title, 'Issue title', { min: 0, max: 200 });
  }

  if (description !== undefined) {
    validateStringField(errors, description, 'Issue description', { min: 0, max: 2000 });
  }

  if (project !== undefined && project !== null && project !== '' && !isValidObjectId(project)) {
    errors.push('Project must be a valid MongoDB ObjectId');
  }

  if (
    excludeIssueId !== undefined &&
    excludeIssueId !== null &&
    excludeIssueId !== '' &&
    !isValidObjectId(excludeIssueId)
  ) {
    errors.push('Excluded issue ID must be a valid MongoDB ObjectId');
  }

  if (limit !== undefined && limit !== null && limit !== '') {
    const parsed = Number(limit);
    if (
      (typeof limit !== 'number' && typeof limit !== 'string') ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > 10
    ) {
      errors.push('Limit must be an integer between 1 and 10');
    }
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Validate payload for POST /api/triage/analyze.
 */
const validateTriagePayload = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createHttpError('Request body must be a JSON object', 400));
  }

  const { title, description, project, excludeIssueId } = req.body;
  const errors = [];

  if (title === undefined) {
    errors.push('Issue title is required for triage analysis');
  } else {
    validateStringField(errors, title, 'Issue title', { min: 2, max: 200 });
  }

  if (description !== undefined) {
    validateStringField(errors, description, 'Issue description', { min: 0, max: 2000 });
  }

  if (project !== undefined && project !== null && project !== '' && !isValidObjectId(project)) {
    errors.push('Project must be a valid MongoDB ObjectId');
  }

  if (
    excludeIssueId !== undefined &&
    excludeIssueId !== null &&
    excludeIssueId !== '' &&
    !isValidObjectId(excludeIssueId)
  ) {
    errors.push('Excluded issue ID must be a valid MongoDB ObjectId');
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

/**
 * Validate optional filter query parameters on GET /api/analytics.
 */
const validateAnalyticsQuery = (req, res, next) => {
  const { project, sprint, startDate, endDate } = req.query;
  const errors = [];

  if (project !== undefined && project !== '' && !isValidObjectId(project)) {
    errors.push('Project filter must be a valid MongoDB ObjectId');
  }

  if (
    sprint !== undefined &&
    sprint !== '' &&
    sprint !== 'unassigned' &&
    !isValidObjectId(sprint)
  ) {
    errors.push('Sprint filter must be a valid MongoDB ObjectId or "unassigned"');
  }

  const parseDateParam = (value, label, isEndDate = false) => {
    if (typeof value !== 'string') {
      errors.push(`${label} must be a valid ISO date`);
      return null;
    }
    const normalized =
      isEndDate && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59.999Z` : value;
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) {
      errors.push(`${label} must be a valid ISO date`);
      return null;
    }
    return parsed;
  };

  const parsedStart =
    startDate !== undefined && startDate !== ''
      ? parseDateParam(startDate, 'Start date')
      : null;
  const parsedEnd =
    endDate !== undefined && endDate !== ''
      ? parseDateParam(endDate, 'End date', true)
      : null;

  if (parsedStart && parsedEnd && parsedEnd < parsedStart) {
    errors.push('End date must be on or after start date');
  }

  if (errors.length > 0) {
    return next(createHttpError(errors[0], 400, errors));
  }

  next();
};

module.exports = {
  createHttpError,
  validateObjectId,
  validateProjectPayload,
  validateIssuePayload,
  validateIssueQuery,
  validateDevelopmentLinkPayload,
  validateCommentPayload,
  validateSprintPayload,
  validateSprintQuery,
  validateDuplicateCheckPayload,
  validateTriagePayload,
  validateAnalyticsQuery,
};
