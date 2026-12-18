const Issue = require('../models/Issue');
const IssueActivity = require('../models/IssueActivity');
const Project = require('../models/Project');
const Sprint = require('../models/Sprint');
const { createHttpError } = require('../middleware/validationMiddleware');
const {
  computeSlaFields,
  serializeIssueWithSla,
  buildSlaMongoFilter,
} = require('../services/slaService');
const {
  ISSUE_KEY_PATTERN,
  ensureIssueKeysMigrated,
  getNextIssueKey,
} = require('../services/issueKeyService');
const { findPossibleDuplicates } = require('../services/triageService');
const {
  MAX_DEVELOPMENT_LINKS,
  validateAndNormalizeGithubUrl,
  sanitizeDevelopmentLink,
} = require('../services/githubLinkService');

const ISSUE_FIELDS = [
  'title',
  'description',
  'status',
  'priority',
  'assignee',
  'project',
  'dueDate',
  'sprint',
  'storyPoints',
  'stepsToReproduce',
  'expectedBehavior',
  'actualBehavior',
  'environment',
  'developmentLinks',
];

const pickIssueFields = (body) => {
  const payload = {};
  for (const field of ISSUE_FIELDS) {
    if (body[field] !== undefined) {
      payload[field] = body[field];
    }
  }
  return payload;
};

const pickEnvironmentFields = (envObj = {}) => {
  const sanitized = {};
  for (const key of Issue.ENVIRONMENT_FIELDS) {
    if (envObj[key] !== undefined) {
      sanitized[key] = typeof envObj[key] === 'string' ? envObj[key].trim() : '';
    }
  }
  return sanitized;
};

const normalizeEnvironmentObject = (envObj) => ({
  browser: envObj?.browser || '',
  operatingSystem: envObj?.operatingSystem || '',
  device: envObj?.device || '',
  appVersion: envObj?.appVersion || '',
});

const normalizeDueDate = (value) => {
  if (value === null || value === '') return null;
  return new Date(value);
};

const normalizeSprint = (value) => {
  if (value === null || value === '') return null;
  return value;
};

const normalizeStoryPoints = (value) => {
  if (value === null || value === '') return null;
  return Number(value);
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validateSprintAssignment = async (sprintId, targetProjectId) => {
  if (!sprintId) return null;

  const sprintDoc = await Sprint.findById(sprintId);
  if (!sprintDoc) {
    throw createHttpError('Referenced sprint not found', 404);
  }
  if (String(sprintDoc.project) !== String(targetProjectId)) {
    throw createHttpError("Selected sprint does not belong to the issue's project", 400);
  }
  if (sprintDoc.status === 'completed') {
    throw createHttpError('Cannot assign an issue to a completed sprint', 400);
  }
  return sprintDoc;
};

const buildUpdateActivities = (issue, prev) => {
  const activities = [];

  if (issue.status !== prev.status) {
    activities.push({
      issue: issue._id,
      type: 'status_change',
      author: 'System',
      message: `Status changed from "${prev.status}" to "${issue.status}"`,
      changes: [{ field: 'status', from: prev.status, to: issue.status }],
    });
  }

  if (issue.priority !== prev.priority) {
    activities.push({
      issue: issue._id,
      type: 'priority_change',
      author: 'System',
      message: `Priority changed from "${prev.priority}" to "${issue.priority}"`,
      changes: [{ field: 'priority', from: prev.priority, to: issue.priority }],
    });
  }

  const nextAssignee = issue.assignee || '';
  if (nextAssignee !== prev.assignee) {
    const fromLabel = prev.assignee || 'Unassigned';
    const toLabel = nextAssignee || 'Unassigned';
    activities.push({
      issue: issue._id,
      type: 'assignee_change',
      author: 'System',
      message: `Assignee changed from "${fromLabel}" to "${toLabel}"`,
      changes: [{ field: 'assignee', from: fromLabel, to: toLabel }],
    });
  }

  const nextSprintId = issue.sprint ? String(issue.sprint) : null;
  if (nextSprintId !== prev.sprintId) {
    const fromSprint = prev.sprintName || 'Backlog';
    const toSprint = prev.nextSprintName || 'Backlog';
    activities.push({
      issue: issue._id,
      type: 'sprint_change',
      author: 'System',
      message: `Sprint changed from "${fromSprint}" to "${toSprint}"`,
      changes: [{ field: 'sprint', from: fromSprint, to: toSprint }],
    });
  }

  const otherChanges = [];
  if (issue.title !== prev.title) {
    otherChanges.push({ field: 'title', from: prev.title, to: issue.title });
  }
  if ((issue.description || '') !== prev.description) {
    otherChanges.push({
      field: 'description',
      from: prev.description ? '(updated)' : '(empty)',
      to: issue.description ? '(updated)' : '(empty)',
    });
  }
  if (String(issue.project) !== prev.project) {
    otherChanges.push({
      field: 'project',
      from: prev.project,
      to: String(issue.project),
    });
  }

  const nextDueDate = issue.dueDate ? issue.dueDate.toISOString() : null;
  if (nextDueDate !== prev.dueDate) {
    otherChanges.push({
      field: 'dueDate',
      from: prev.dueDate || 'Policy SLA',
      to: nextDueDate || 'Policy SLA',
    });
  }

  if ((issue.storyPoints ?? null) !== prev.storyPoints) {
    otherChanges.push({
      field: 'storyPoints',
      from: prev.storyPoints ?? 'Unestimated',
      to: issue.storyPoints ?? 'Unestimated',
    });
  }
  if ((issue.stepsToReproduce || '') !== prev.stepsToReproduce) {
    otherChanges.push({
      field: 'stepsToReproduce',
      from: prev.stepsToReproduce ? '(updated)' : '(empty)',
      to: issue.stepsToReproduce ? '(updated)' : '(empty)',
    });
  }
  if ((issue.expectedBehavior || '') !== prev.expectedBehavior) {
    otherChanges.push({
      field: 'expectedBehavior',
      from: prev.expectedBehavior ? '(updated)' : '(empty)',
      to: issue.expectedBehavior ? '(updated)' : '(empty)',
    });
  }
  if ((issue.actualBehavior || '') !== prev.actualBehavior) {
    otherChanges.push({
      field: 'actualBehavior',
      from: prev.actualBehavior ? '(updated)' : '(empty)',
      to: issue.actualBehavior ? '(updated)' : '(empty)',
    });
  }

  const nextEnv = normalizeEnvironmentObject(issue.environment);
  const envChanged = Issue.ENVIRONMENT_FIELDS.some(
    (key) => nextEnv[key] !== prev.environment[key]
  );
  if (envChanged) {
    otherChanges.push({
      field: 'environment',
      from: Object.values(prev.environment).some(Boolean) ? '(updated)' : '(empty)',
      to: Object.values(nextEnv).some(Boolean) ? '(updated)' : '(empty)',
    });
  }

  const nextLinksCount = Array.isArray(issue.developmentLinks) ? issue.developmentLinks.length : 0;
  if (nextLinksCount !== prev.developmentLinksCount || prev.developmentLinksModified) {
    otherChanges.push({
      field: 'developmentLinks',
      from: `${prev.developmentLinksCount} link(s)`,
      to: `${nextLinksCount} link(s)`,
    });
  }

  if (otherChanges.length > 0) {
    const fieldNames = otherChanges.map((item) => item.field).join(', ');
    activities.push({
      issue: issue._id,
      type: 'field_update',
      author: 'System',
      message: `Updated ${fieldNames}`,
      changes: otherChanges,
    });
  }

  return activities;
};

/**
 * GET /api/issues
 * List issues with optional status, priority, project, sprint, slaStatus, and title search filters,
 * pagination (page, limit), and newest-first sorting.
 */
const getIssues = async (req, res, next) => {
  try {
    const { status, priority, project, sprint, slaStatus, search } = req.query;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const now = new Date();

    const baseFilter = {};
    if (status) {
      baseFilter.status = status;
    }
    if (priority) {
      baseFilter.priority = priority;
    }
    if (project) {
      baseFilter.project = project;
    }
    if (sprint === 'unassigned') {
      baseFilter.sprint = null;
    } else if (sprint) {
      baseFilter.sprint = sprint;
    }
    if (search && search.trim().length > 0) {
      const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
      baseFilter.$or = [{ title: searchRegex }, { issueKey: searchRegex }];
    }

    const slaFilter = buildSlaMongoFilter(slaStatus, now);
    const queryFilter = slaFilter
      ? Object.keys(baseFilter).length > 0
        ? { $and: [baseFilter, slaFilter] }
        : slaFilter
      : baseFilter;

    const [issues, total] = await Promise.all([
      Issue.find(queryFilter)
        .populate('project', 'name')
        .populate('sprint', 'name status startDate endDate')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Issue.countDocuments(queryFilter),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.status(200).json({
      success: true,
      count: issues.length,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      data: issues.map((item) => serializeIssueWithSla(item, now)),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/issues/:id
 * Return a single issue by ID with project, sprint, and server-computed SLA metadata.
 */
const getIssueById = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id)
      .populate('project', 'name description')
      .populate('sprint', 'name status startDate endDate');

    if (!issue) {
      return next(createHttpError('Issue not found', 404));
    }

    res.status(200).json({
      success: true,
      data: serializeIssueWithSla(issue),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/issues/key/:issueKey
 * Return a single issue by its human-readable key (e.g. DEV-101).
 */
const getIssueByKey = async (req, res, next) => {
  try {
    const rawKey = String(req.params.issueKey || '').trim().toUpperCase();
    if (!ISSUE_KEY_PATTERN.test(rawKey)) {
      return next(createHttpError('Invalid issueKey format (expected DEV-<number>)', 400));
    }

    const issue = await Issue.findOne({ issueKey: rawKey })
      .populate('project', 'name description')
      .populate('sprint', 'name status startDate endDate');

    if (!issue) {
      return next(createHttpError('Issue not found', 404));
    }

    res.status(200).json({
      success: true,
      data: serializeIssueWithSla(issue),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/issues
 * Create a new issue after verifying referenced project and optional sprint exist,
 * compute SLA deadline fields in UTC, allocate a sequential DEV-xxx key, and log creation.
 */
const createIssue = async (req, res, next) => {
  try {
    const payload = pickIssueFields(req.body);

    const projectExists = await Project.exists({ _id: payload.project });
    if (!projectExists) {
      return next(createHttpError('Referenced project not found', 404));
    }

    if (payload.sprint !== undefined) {
      payload.sprint = normalizeSprint(payload.sprint);
    }
    if (payload.sprint) {
      await validateSprintAssignment(payload.sprint, payload.project);
    }

    if (payload.storyPoints !== undefined) {
      payload.storyPoints = normalizeStoryPoints(payload.storyPoints);
    }

    const now = new Date();
    payload.createdAt = now;
    if (payload.dueDate !== undefined) {
      payload.dueDate = normalizeDueDate(payload.dueDate);
    }

    const slaFields = computeSlaFields({
      priority: payload.priority || 'medium',
      createdAt: now,
      dueDate: payload.dueDate,
    });
    payload.slaTargetHours = slaFields.slaTargetHours;
    payload.slaDueAt = slaFields.slaDueAt;

    if (payload.status === 'done') {
      payload.resolvedAt = now;
    }

    if (payload.environment !== undefined) {
      payload.environment = {
        ...normalizeEnvironmentObject(),
        ...pickEnvironmentFields(payload.environment),
      };
    }

    if (payload.developmentLinks !== undefined) {
      payload.developmentLinks = payload.developmentLinks.map((lnk) =>
        sanitizeDevelopmentLink(lnk)
      );
    }

    await ensureIssueKeysMigrated();

    let issue = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      payload.issueKey = await getNextIssueKey();
      try {
        issue = await Issue.create(payload);
        break;
      } catch (err) {
        if (err.code === 11000 && err.keyPattern?.issueKey && attempt < 2) {
          continue;
        }
        throw err;
      }
    }

    const keyPrefix = issue.issueKey ? `${issue.issueKey} ` : '';
    await IssueActivity.create({
      issue: issue._id,
      type: 'created',
      author: 'System',
      message: `Issue ${keyPrefix}created with status "${issue.status}" and priority "${issue.priority}"`,
      changes: [
        { field: 'status', from: null, to: issue.status },
        { field: 'priority', from: null, to: issue.priority },
      ],
    });

    await issue.populate([
      { path: 'project', select: 'name' },
      { path: 'sprint', select: 'name status startDate endDate' },
    ]);

    res.status(201).json({
      success: true,
      message: 'Issue created successfully',
      data: serializeIssueWithSla(issue),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/issues/:id
 * Fetch existing issue, validate project/sprint consistency, apply updates,
 * recalculate SLA fields, manage resolvedAt transitions, and log diffs after save.
 */
const updateIssue = async (req, res, next) => {
  try {
    const existingIssue = await Issue.findById(req.params.id).populate('sprint', 'name');
    if (!existingIssue) {
      return next(createHttpError('Issue not found', 404));
    }

    const updates = pickIssueFields(req.body);
    const targetProjectId = updates.project ?? existingIssue.project;
    const projectChanged =
      updates.project !== undefined &&
      String(updates.project) !== String(existingIssue.project);

    if (projectChanged) {
      const projectExists = await Project.exists({ _id: updates.project });
      if (!projectExists) {
        return next(createHttpError('Referenced project not found', 404));
      }
      if (existingIssue.sprint && updates.sprint === undefined) {
        return next(
          createHttpError(
            'Clear or update the sprint when moving an issue to a different project',
            400
          )
        );
      }
    }

    const prevSprintId = existingIssue.sprint?._id
      ? String(existingIssue.sprint._id)
      : existingIssue.sprint
        ? String(existingIssue.sprint)
        : null;
    const prevSprintName = existingIssue.sprint ? existingIssue.sprint.name : null;
    let nextSprintName = prevSprintName;

    if (updates.sprint !== undefined) {
      updates.sprint = normalizeSprint(updates.sprint);
    }

    const targetSprintId =
      updates.sprint !== undefined ? updates.sprint : prevSprintId;
    const sprintChanged = targetSprintId !== prevSprintId;

    if (targetSprintId && (sprintChanged || projectChanged)) {
      const sprintDoc = await validateSprintAssignment(targetSprintId, targetProjectId);
      nextSprintName = sprintDoc.name;
    } else if (updates.sprint !== undefined && !targetSprintId) {
      nextSprintName = null;
    }

    const prevSnapshot = {
      title: existingIssue.title,
      description: existingIssue.description || '',
      status: existingIssue.status,
      priority: existingIssue.priority,
      assignee: existingIssue.assignee || '',
      project: String(existingIssue.project),
      dueDate: existingIssue.dueDate ? existingIssue.dueDate.toISOString() : null,
      sprintId: prevSprintId,
      sprintName: prevSprintName,
      nextSprintName,
      storyPoints: existingIssue.storyPoints ?? null,
      stepsToReproduce: existingIssue.stepsToReproduce || '',
      expectedBehavior: existingIssue.expectedBehavior || '',
      actualBehavior: existingIssue.actualBehavior || '',
      environment: normalizeEnvironmentObject(existingIssue.environment),
      developmentLinksCount: Array.isArray(existingIssue.developmentLinks)
        ? existingIssue.developmentLinks.length
        : 0,
      developmentLinksModified: updates.developmentLinks !== undefined,
    };

    if (updates.dueDate !== undefined) {
      updates.dueDate = normalizeDueDate(updates.dueDate);
    }
    if (updates.storyPoints !== undefined) {
      updates.storyPoints = normalizeStoryPoints(updates.storyPoints);
    }
    if (updates.environment !== undefined) {
      updates.environment = {
        ...prevSnapshot.environment,
        ...pickEnvironmentFields(updates.environment),
      };
    }
    if (updates.developmentLinks !== undefined) {
      updates.developmentLinks = updates.developmentLinks.map((lnk) =>
        sanitizeDevelopmentLink(lnk)
      );
    }

    // Restore plain ObjectId before applying updates so existingIssue.sprint saves cleanly
    existingIssue.sprint = prevSprintId;
    for (const [key, value] of Object.entries(updates)) {
      existingIssue[key] = value;
    }

    if (updates.status !== undefined) {
      if (updates.status === 'done' && prevSnapshot.status !== 'done') {
        existingIssue.resolvedAt = new Date();
      } else if (updates.status !== 'done' && prevSnapshot.status === 'done') {
        existingIssue.resolvedAt = null;
      }
    }

    if (
      updates.priority !== undefined ||
      updates.dueDate !== undefined ||
      !existingIssue.slaDueAt
    ) {
      const slaFields = computeSlaFields({
        priority: existingIssue.priority,
        createdAt: existingIssue.createdAt,
        dueDate: existingIssue.dueDate,
      });
      existingIssue.slaTargetHours = slaFields.slaTargetHours;
      existingIssue.slaDueAt = slaFields.slaDueAt;
    }

    await existingIssue.save();

    const activities = buildUpdateActivities(existingIssue, prevSnapshot);
    if (activities.length > 0) {
      await IssueActivity.insertMany(activities);
    }

    await existingIssue.populate([
      { path: 'project', select: 'name' },
      { path: 'sprint', select: 'name status startDate endDate' },
    ]);

    res.status(200).json({
      success: true,
      message: 'Issue updated successfully',
      data: serializeIssueWithSla(existingIssue),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/issues/:id
 * Delete an issue and clean up all associated activity and comment records.
 */
const deleteIssue = async (req, res, next) => {
  try {
    const issue = await Issue.findByIdAndDelete(req.params.id);

    if (!issue) {
      return next(createHttpError('Issue not found', 404));
    }

    await IssueActivity.deleteMany({ issue: issue._id });

    res.status(200).json({
      success: true,
      message: 'Issue deleted successfully',
      data: issue,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/issues/duplicates
 * Return rule-based possible duplicate issues using Jaccard text similarity.
 * Does not mutate existing records or block creation.
 */
const checkDuplicateIssues = async (req, res, next) => {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const project = req.body.project || null;
    const excludeIssueId = req.body.excludeIssueId || null;
    const limit = req.body.limit !== undefined && req.body.limit !== '' ? Number(req.body.limit) : undefined;

    if (project) {
      const projectExists = await Project.exists({ _id: project });
      if (!projectExists) {
        return next(createHttpError('Referenced project not found', 404));
      }
    }

    const result = await findPossibleDuplicates({
      title,
      description,
      project,
      excludeIssueId,
      limit,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/issues/:id/links
 * Attach a validated GitHub PR or commit link to an existing issue.
 */
const addDevelopmentLink = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) {
      return next(createHttpError('Issue not found', 404));
    }

    const currentLinks = Array.isArray(issue.developmentLinks) ? issue.developmentLinks : [];
    if (currentLinks.length >= MAX_DEVELOPMENT_LINKS) {
      return next(
        createHttpError(
          `Cannot attach more than ${MAX_DEVELOPMENT_LINKS} development links per issue`,
          400
        )
      );
    }

    const sanitized = sanitizeDevelopmentLink(req.body);
    const duplicate = currentLinks.some((lnk) => lnk.url === sanitized.url);
    if (duplicate) {
      return next(
        createHttpError('This GitHub URL is already linked to the issue', 409)
      );
    }

    issue.developmentLinks.push(sanitized);
    await issue.save();

    const addedLink = issue.developmentLinks[issue.developmentLinks.length - 1];
    const refLabel = addedLink.reference ? ` (${addedLink.reference})` : '';
    await IssueActivity.create({
      issue: issue._id,
      type: 'field_update',
      author: 'System',
      message: `Linked GitHub ${addedLink.type === 'commit' ? 'commit' : 'pull request'}${refLabel}`,
      changes: [{ field: 'developmentLinks', from: null, to: addedLink.url }],
    });

    await issue.populate([
      { path: 'project', select: 'name' },
      { path: 'sprint', select: 'name status startDate endDate' },
    ]);

    res.status(201).json({
      success: true,
      message: 'Development link added successfully',
      data: addedLink,
      issue: serializeIssueWithSla(issue),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/issues/:id/links/:linkId
 * Edit an existing development link belonging to an issue while preserving other links.
 */
const updateDevelopmentLink = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) {
      return next(createHttpError('Issue not found', 404));
    }

    const targetLink = issue.developmentLinks.id(req.params.linkId);
    if (!targetLink) {
      return next(createHttpError('Development link not found', 404));
    }

    const nextType = req.body.type !== undefined ? req.body.type : targetLink.type;
    const nextUrlRaw = req.body.url !== undefined ? req.body.url : targetLink.url;
    const urlCheck = validateAndNormalizeGithubUrl(nextUrlRaw, nextType);
    if (!urlCheck.valid) {
      return next(createHttpError(urlCheck.error, 400));
    }

    const duplicate = issue.developmentLinks.some(
      (lnk) => String(lnk._id) !== String(targetLink._id) && lnk.url === urlCheck.normalizedUrl
    );
    if (duplicate) {
      return next(
        createHttpError('Another link on this issue already uses this GitHub URL', 409)
      );
    }

    const prevUrl = targetLink.url;
    const prevStatus = targetLink.status;
    const updatedFields = sanitizeDevelopmentLink(req.body, targetLink);

    targetLink.type = updatedFields.type;
    targetLink.url = updatedFields.url;
    targetLink.title = updatedFields.title;
    targetLink.reference = updatedFields.reference;
    targetLink.status = updatedFields.status;

    await issue.save();

    await IssueActivity.create({
      issue: issue._id,
      type: 'field_update',
      author: 'System',
      message: `Updated GitHub ${targetLink.type === 'commit' ? 'commit' : 'pull request'} link`,
      changes: [
        {
          field: 'developmentLinks',
          from: prevUrl === targetLink.url ? prevStatus : prevUrl,
          to: prevUrl === targetLink.url ? targetLink.status : targetLink.url,
        },
      ],
    });

    await issue.populate([
      { path: 'project', select: 'name' },
      { path: 'sprint', select: 'name status startDate endDate' },
    ]);

    res.status(200).json({
      success: true,
      message: 'Development link updated successfully',
      data: targetLink,
      issue: serializeIssueWithSla(issue),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/issues/:id/links/:linkId
 * Remove one development link from an issue without affecting other links.
 */
const deleteDevelopmentLink = async (req, res, next) => {
  try {
    const issue = await Issue.findById(req.params.id);
    if (!issue) {
      return next(createHttpError('Issue not found', 404));
    }

    const targetLink = issue.developmentLinks.id(req.params.linkId);
    if (!targetLink) {
      return next(createHttpError('Development link not found', 404));
    }

    const removedUrl = targetLink.url;
    const removedType = targetLink.type;
    const removedRef = targetLink.reference;
    targetLink.deleteOne();

    await issue.save();

    await IssueActivity.create({
      issue: issue._id,
      type: 'field_update',
      author: 'System',
      message: `Removed GitHub ${removedType === 'commit' ? 'commit' : 'pull request'}${removedRef ? ` (${removedRef})` : ''}`,
      changes: [{ field: 'developmentLinks', from: removedUrl, to: null }],
    });

    await issue.populate([
      { path: 'project', select: 'name' },
      { path: 'sprint', select: 'name status startDate endDate' },
    ]);

    res.status(200).json({
      success: true,
      message: 'Development link removed successfully',
      data: { _id: req.params.linkId, url: removedUrl },
      issue: serializeIssueWithSla(issue),
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
