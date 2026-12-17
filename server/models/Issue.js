const mongoose = require('mongoose');
const {
  DEVELOPMENT_LINK_TYPES,
  DEVELOPMENT_LINK_STATUSES,
  DEVELOPMENT_LINK_FIELDS,
  MAX_DEVELOPMENT_LINKS,
} = require('../services/githubLinkService');

const ISSUE_STATUSES = ['todo', 'in-progress', 'done'];
const ISSUE_PRIORITIES = ['low', 'medium', 'high', 'critical'];
const ENVIRONMENT_FIELDS = ['browser', 'operatingSystem', 'device', 'appVersion'];

const environmentSchema = new mongoose.Schema(
  {
    browser: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Browser cannot exceed 100 characters'],
    },
    operatingSystem: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Operating system cannot exceed 100 characters'],
    },
    device: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Device cannot exceed 100 characters'],
    },
    appVersion: {
      type: String,
      trim: true,
      default: '',
      maxlength: [50, 'App version cannot exceed 50 characters'],
    },
  },
  { _id: false }
);

const developmentLinkSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: [true, 'Development link type is required'],
      enum: {
        values: DEVELOPMENT_LINK_TYPES,
        message: 'Development link type must be pull_request or commit',
      },
    },
    url: {
      type: String,
      required: [true, 'GitHub URL is required'],
      trim: true,
      maxlength: [500, 'GitHub URL cannot exceed 500 characters'],
    },
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Link title cannot exceed 200 characters'],
    },
    reference: {
      type: String,
      trim: true,
      default: '',
      maxlength: [64, 'Link reference cannot exceed 64 characters'],
    },
    status: {
      type: String,
      enum: {
        values: DEVELOPMENT_LINK_STATUSES,
        message: 'Link status must be one of: open, merged, closed, unknown',
      },
      default: 'unknown',
    },
  },
  { timestamps: true }
);

const issueSchema = new mongoose.Schema(
  {
    issueKey: {
      type: String,
      trim: true,
      uppercase: true,
      match: [/^DEV-\d+$/, 'Issue key must match DEV-<number> format'],
    },
    title: {
      type: String,
      required: [true, 'Issue title is required'],
      trim: true,
      minlength: [2, 'Issue title must be at least 2 characters'],
      maxlength: [200, 'Issue title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Issue description cannot exceed 2000 characters'],
    },
    stepsToReproduce: {
      type: String,
      trim: true,
      default: '',
      maxlength: [3000, 'Steps to reproduce cannot exceed 3000 characters'],
    },
    expectedBehavior: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Expected behavior cannot exceed 2000 characters'],
    },
    actualBehavior: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Actual behavior cannot exceed 2000 characters'],
    },
    environment: {
      type: environmentSchema,
      default: () => ({
        browser: '',
        operatingSystem: '',
        device: '',
        appVersion: '',
      }),
    },
    developmentLinks: {
      type: [developmentLinkSchema],
      default: [],
      validate: {
        validator: (links) => Array.isArray(links) && links.length <= MAX_DEVELOPMENT_LINKS,
        message: `Cannot attach more than ${MAX_DEVELOPMENT_LINKS} development links per issue`,
      },
    },
    status: {
      type: String,
      enum: {
        values: ISSUE_STATUSES,
        message: 'Status must be one of: todo, in-progress, done',
      },
      default: 'todo',
    },
    priority: {
      type: String,
      enum: {
        values: ISSUE_PRIORITIES,
        message: 'Priority must be one of: low, medium, high, critical',
      },
      default: 'medium',
    },
    assignee: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Assignee name cannot exceed 100 characters'],
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project reference is required'],
    },
    sprint: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Sprint',
      default: null,
    },
    storyPoints: {
      type: Number,
      default: null,
      min: [1, 'Story points must be at least 1'],
      max: [21, 'Story points cannot exceed 21'],
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    slaTargetHours: {
      type: Number,
      default: null,
    },
    slaDueAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Speed up common issue queries (project filter + newest-first sort, status/priority filters)
issueSchema.index({ project: 1, createdAt: -1 });
issueSchema.index({ status: 1, priority: 1 });
issueSchema.index({ slaDueAt: 1, status: 1 });
issueSchema.index({ sprint: 1, status: 1 });
issueSchema.index({ issueKey: 1 }, { unique: true, sparse: true });

const Issue = mongoose.model('Issue', issueSchema);
Issue.STATUSES = ISSUE_STATUSES;
Issue.PRIORITIES = ISSUE_PRIORITIES;
Issue.ENVIRONMENT_FIELDS = ENVIRONMENT_FIELDS;
Issue.DEVELOPMENT_LINK_TYPES = DEVELOPMENT_LINK_TYPES;
Issue.DEVELOPMENT_LINK_STATUSES = DEVELOPMENT_LINK_STATUSES;
Issue.DEVELOPMENT_LINK_FIELDS = DEVELOPMENT_LINK_FIELDS;
Issue.MAX_DEVELOPMENT_LINKS = MAX_DEVELOPMENT_LINKS;

module.exports = Issue;
