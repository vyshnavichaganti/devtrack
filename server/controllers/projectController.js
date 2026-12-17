const Project = require('../models/Project');
const Issue = require('../models/Issue');
const Sprint = require('../models/Sprint');
const { createHttpError } = require('../middleware/validationMiddleware');

const PROJECT_FIELDS = ['name', 'description'];

const pickProjectFields = (body) => {
  const payload = {};
  for (const field of PROJECT_FIELDS) {
    if (body[field] !== undefined) {
      payload[field] = body[field];
    }
  }
  return payload;
};

/**
 * GET /api/projects
 * Return all projects sorted newest-first.
 */
const getProjects = async (req, res, next) => {
  try {
    const projects = await Project.find().sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: projects.length,
      data: projects,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/projects/:id
 * Return a single project by ID.
 */
const getProjectById = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.id);

    if (!project) {
      return next(createHttpError('Project not found', 404));
    }

    res.status(200).json({
      success: true,
      data: project,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/projects
 * Create a new project.
 */
const createProject = async (req, res, next) => {
  try {
    const payload = pickProjectFields(req.body);
    const project = await Project.create(payload);

    res.status(201).json({
      success: true,
      message: 'Project created successfully',
      data: project,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/projects/:id
 * Update an existing project by ID.
 */
const updateProject = async (req, res, next) => {
  try {
    const updates = pickProjectFields(req.body);

    const project = await Project.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: 'after',
      runValidators: true,
    });

    if (!project) {
      return next(createHttpError('Project not found', 404));
    }

    res.status(200).json({
      success: true,
      message: 'Project updated successfully',
      data: project,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/projects/:id
 * Reject deletion with 409 Conflict if any issues still reference the project.
 */
const deleteProject = async (req, res, next) => {
  try {
    const project = await Project.findById(req.params.id);

    if (!project) {
      return next(createHttpError('Project not found', 404));
    }

    const [linkedIssueCount, linkedSprintCount] = await Promise.all([
      Issue.countDocuments({ project: project._id }),
      Sprint.countDocuments({ project: project._id }),
    ]);

    if (linkedIssueCount > 0) {
      return next(
        createHttpError(
          `Cannot delete project because it still has ${linkedIssueCount} associated issue(s). Delete or reassign those issues first.`,
          409
        )
      );
    }

    if (linkedSprintCount > 0) {
      return next(
        createHttpError(
          `Cannot delete project because it still has ${linkedSprintCount} sprint(s). Delete those sprints first.`,
          409
        )
      );
    }

    await project.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Project deleted successfully',
      data: project,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
};
