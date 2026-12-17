const mongoose = require('mongoose');

const ACTIVITY_TYPES = [
  'created',
  'comment',
  'status_change',
  'priority_change',
  'assignee_change',
  'sprint_change',
  'field_update',
];

const changeSchema = new mongoose.Schema(
  {
    field: {
      type: String,
      required: true,
      trim: true,
    },
    from: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    to: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { _id: false }
);

const issueActivitySchema = new mongoose.Schema(
  {
    issue: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Issue',
      required: [true, 'Issue reference is required'],
    },
    type: {
      type: String,
      enum: {
        values: ACTIVITY_TYPES,
        message: 'Invalid activity type',
      },
      required: [true, 'Activity type is required'],
    },
    author: {
      type: String,
      trim: true,
      default: 'System',
      maxlength: [100, 'Author name cannot exceed 100 characters'],
    },
    message: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
    },
    changes: {
      type: [changeSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

issueActivitySchema.index({ issue: 1, createdAt: 1 });

const IssueActivity = mongoose.model('IssueActivity', issueActivitySchema);
IssueActivity.TYPES = ACTIVITY_TYPES;

module.exports = IssueActivity;
