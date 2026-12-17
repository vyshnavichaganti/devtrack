const mongoose = require('mongoose');

const SPRINT_STATUSES = ['planned', 'active', 'completed'];

const sprintSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Sprint name is required'],
      trim: true,
      minlength: [2, 'Sprint name must be at least 2 characters'],
      maxlength: [100, 'Sprint name cannot exceed 100 characters'],
    },
    goal: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Sprint goal cannot exceed 500 characters'],
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project reference is required'],
    },
    status: {
      type: String,
      enum: {
        values: SPRINT_STATUSES,
        message: 'Sprint status must be one of: planned, active, completed',
      },
      default: 'planned',
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
  },
  {
    timestamps: true,
  }
);

sprintSchema.index({ project: 1, status: 1, startDate: -1 });

const Sprint = mongoose.model('Sprint', sprintSchema);
Sprint.STATUSES = SPRINT_STATUSES;

module.exports = Sprint;
