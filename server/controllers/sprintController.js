const Sprint = require('../models/Sprint');
const Project = require('../models/Project');
const Issue = require('../models/Issue');
const { createHttpError } = require('../middleware/validationMiddleware');
const { serializeIssueWithSla } = require('../services/slaService');

const SPRINT_FIELDS = ['name', 'goal', 'project', 'status', 'startDate', 'endDate'];

const ALLOWED_TRANSITIONS = {
  planned: ['planned', 'active'],
  active: ['active', 'planned', 'completed'],
  completed: ['completed'],
};

const pickSprintFields = (body) => {
  const payload = {};
  for (const field of SPRINT_FIELDS) {
    if (body[field] !== undefined) {
      payload[field] = body[field];
    }
  }
  return payload;
};

const computeSprintProgress = (issues) => {
  const totalIssues = issues.length;
  const completedIssues = issues.filter((issue) => issue.status === 'done').length;
  const remainingIssues = totalIssues - completedIssues;

  const totalStoryPoints = issues.reduce(
    (sum, issue) => sum + (issue.storyPoints || 0),
    0
  );
  const completedStoryPoints = issues.reduce(
    (sum, issue) => sum + (issue.status === 'done' ? issue.storyPoints || 0 : 0),
    0
  );

  const completionPercentage =
    totalIssues > 0 ? Math.round((completedIssues / totalIssues) * 100) : 0;

  return {
    totalIssues,
    completedIssues,
    remainingIssues,
    totalStoryPoints,
    completedStoryPoints,
    completionPercentage,
  };
};

const buildProgressMap = async (sprintIds) => {
  if (sprintIds.length === 0) return {};

  const rows = await Issue.aggregate([
    { $match: { sprint: { $in: sprintIds } } },
    {
      $group: {
        _id: '$sprint',
        totalIssues: { $sum: 1 },
        completedIssues: {
          $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] },
        },
        totalStoryPoints: { $sum: { $ifNull: ['$storyPoints', 0] } },
        completedStoryPoints: {
          $sum: {
            $cond: [
              { $eq: ['$status', 'done'] },
              { $ifNull: ['$storyPoints', 0] },
              0,
            ],
          },
        },
      },
    },
  ]);

  const map = {};
  for (const row of rows) {
    const remainingIssues = row.totalIssues - row.completedIssues;
    const completionPercentage =
      row.totalIssues > 0
        ? Math.round((row.completedIssues / row.totalIssues) * 100)
        : 0;
    map[String(row._id)] = {
      totalIssues: row.totalIssues,
      completedIssues: row.completedIssues,
      remainingIssues,
      totalStoryPoints: row.totalStoryPoints,
      completedStoryPoints: row.completedStoryPoints,
      completionPercentage,
    };
  }
  return map;
};

const EMPTY_PROGRESS = {
  totalIssues: 0,
  completedIssues: 0,
  remainingIssues: 0,
  totalStoryPoints: 0,
  completedStoryPoints: 0,
  completionPercentage: 0,
};

/**
 * GET /api/sprints
 * List sprints with optional project and status filters plus live issue/story-point progress.
 */
const getSprints = async (req, res, next) => {
  try {
    const { project, status } = req.query;
    const filter = {};
    if (project) filter.project = project;
    if (status) filter.status = status;

    const sprints = await Sprint.find(filter)
      .populate('project', 'name')
      .sort({ startDate: -1, createdAt: -1 });

    const progressMap = await buildProgressMap(sprints.map((s) => s._id));
    const data = sprints.map((sprint) => {
      const plain = sprint.toObject();
      plain.progress = progressMap[String(sprint._id)] || { ...EMPTY_PROGRESS };
      return plain;
    });

    res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/sprints/:id
 * Return a single sprint with progress metrics and its assigned issues.
 */
const getSprintById = async (req, res, next) => {
  try {
    const sprint = await Sprint.findById(req.params.id).populate(
      'project',
      'name description'
    );

    if (!sprint) {
      return next(createHttpError('Sprint not found', 404));
    }

    const issues = await Issue.find({ sprint: sprint._id })
      .populate('project', 'name')
      .populate('sprint', 'name status startDate endDate')
      .sort({ createdAt: -1 });

    const now = new Date();
    const plain = sprint.toObject();
    plain.progress = computeSprintProgress(issues);
    plain.issues = issues.map((item) => serializeIssueWithSla(item, now));

    res.status(200).json({
      success: true,
      data: plain,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/sprints
 * Create a new sprint (planned or active) after validating project, date range,
 * and single-active-sprint-per-project rule.
 */
const createSprint = async (req, res, next) => {
  try {
    const payload = pickSprintFields(req.body);

    const projectExists = await Project.exists({ _id: payload.project });
    if (!projectExists) {
      return next(createHttpError('Referenced project not found', 404));
    }

    if (payload.status === 'completed') {
      return next(
        createHttpError('New sprints cannot be created directly as completed', 400)
      );
    }

    if (payload.status === 'active') {
      const activeExists = await Sprint.exists({
        project: payload.project,
        status: 'active',
      });
      if (activeExists) {
        return next(
          createHttpError(
            'This project already has an active sprint. Complete or pause it before activating another.',
            409
          )
        );
      }
    }

    payload.startDate = new Date(payload.startDate);
    payload.endDate = new Date(payload.endDate);

    const sprint = await Sprint.create(payload);
    await sprint.populate('project', 'name');

    const plain = sprint.toObject();
    plain.progress = { ...EMPTY_PROGRESS };

    res.status(201).json({
      success: true,
      message: 'Sprint created successfully',
      data: plain,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/sprints/:id
 * Update a sprint, enforcing date ranges, valid state transitions,
 * single active sprint per project, and sprint completion rules.
 */
const updateSprint = async (req, res, next) => {
  try {
    const existingSprint = await Sprint.findById(req.params.id);
    if (!existingSprint) {
      return next(createHttpError('Sprint not found', 404));
    }

    const updates = pickSprintFields(req.body);

    if (
      updates.project !== undefined &&
      String(updates.project) !== String(existingSprint.project)
    ) {
      const projectExists = await Project.exists({ _id: updates.project });
      if (!projectExists) {
        return next(createHttpError('Referenced project not found', 404));
      }
      const assignedCount = await Issue.countDocuments({ sprint: existingSprint._id });
      if (assignedCount > 0) {
        return next(
          createHttpError(
            'Cannot move sprint to another project while issues are assigned to it',
            409
          )
        );
      }
    }

    const nextStatus = updates.status ?? existingSprint.status;
    const allowedNext = ALLOWED_TRANSITIONS[existingSprint.status] || [];
    if (!allowedNext.includes(nextStatus)) {
      return next(
        createHttpError(
          `Invalid sprint status transition from "${existingSprint.status}" to "${nextStatus}"`,
          400
        )
      );
    }

    const nextStart =
      updates.startDate !== undefined
        ? new Date(updates.startDate)
        : existingSprint.startDate;
    const nextEnd =
      updates.endDate !== undefined ? new Date(updates.endDate) : existingSprint.endDate;

    if (nextEnd <= nextStart) {
      return next(createHttpError('End date must be after start date', 400));
    }

    const targetProjectId = updates.project ?? existingSprint.project;
    if (nextStatus === 'active') {
      const activeExists = await Sprint.exists({
        project: targetProjectId,
        status: 'active',
        _id: { $ne: existingSprint._id },
      });
      if (activeExists) {
        return next(
          createHttpError(
            'This project already has an active sprint. Complete or pause it before activating another.',
            409
          )
        );
      }
    }

    // Completion rule: an active sprint can only complete once no unfinished issues remain.
    if (nextStatus === 'completed' && existingSprint.status !== 'completed') {
      const openIssueCount = await Issue.countDocuments({
        sprint: existingSprint._id,
        status: { $ne: 'done' },
      });
      if (openIssueCount > 0) {
        return next(
          createHttpError(
            `Cannot complete sprint while ${openIssueCount} unfinished issue(s) remain. Move them to Done or unassign them first.`,
            409
          )
        );
      }
    }

    if (updates.startDate !== undefined) updates.startDate = nextStart;
    if (updates.endDate !== undefined) updates.endDate = nextEnd;

    for (const [key, value] of Object.entries(updates)) {
      existingSprint[key] = value;
    }

    await existingSprint.save();
    await existingSprint.populate('project', 'name');

    const progressMap = await buildProgressMap([existingSprint._id]);
    const plain = existingSprint.toObject();
    plain.progress = progressMap[String(existingSprint._id)] || { ...EMPTY_PROGRESS };

    res.status(200).json({
      success: true,
      message: 'Sprint updated successfully',
      data: plain,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/sprints/:id
 * Reject deletion with 409 Conflict if any issues remain assigned to the sprint.
 */
const deleteSprint = async (req, res, next) => {
  try {
    const sprint = await Sprint.findById(req.params.id);

    if (!sprint) {
      return next(createHttpError('Sprint not found', 404));
    }

    const assignedIssueCount = await Issue.countDocuments({ sprint: sprint._id });
    if (assignedIssueCount > 0) {
      return next(
        createHttpError(
          `Cannot delete sprint because ${assignedIssueCount} issue(s) are still assigned to it. Unassign or delete those issues first.`,
          409
        )
      );
    }

    await sprint.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Sprint deleted successfully',
      data: sprint,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getSprints,
  getSprintById,
  createSprint,
  updateSprint,
  deleteSprint,
};
