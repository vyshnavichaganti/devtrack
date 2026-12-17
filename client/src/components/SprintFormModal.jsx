import { useState } from 'react';
import { SPRINT_STATUSES } from '../constants/issueOptions';
import { toDateInputValue } from '../utils/dateFormat';
import { Modal } from './Modal';

export function SprintFormModal({
  isOpen,
  initialSprint,
  projects,
  isSubmitting,
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(initialSprint);
  const [name, setName] = useState(initialSprint?.name || '');
  const [goal, setGoal] = useState(initialSprint?.goal || '');
  const [project, setProject] = useState(
    initialSprint?.project?._id || initialSprint?.project || projects[0]?._id || ''
  );
  const [status, setStatus] = useState(initialSprint?.status || 'planned');
  const [startDate, setStartDate] = useState(
    toDateInputValue(initialSprint?.startDate)
  );
  const [endDate, setEndDate] = useState(toDateInputValue(initialSprint?.endDate));
  const [errors, setErrors] = useState({});

  const availableStatuses = isEditing
    ? SPRINT_STATUSES
    : SPRINT_STATUSES.filter((item) => item.value !== 'completed');

  const validate = () => {
    const nextErrors = {};
    const trimmedName = name.trim();

    if (!trimmedName) {
      nextErrors.name = 'Sprint name is required.';
    } else if (trimmedName.length < 2) {
      nextErrors.name = 'Sprint name must be at least 2 characters.';
    } else if (trimmedName.length > 100) {
      nextErrors.name = 'Sprint name cannot exceed 100 characters.';
    }

    if (!project) {
      nextErrors.project = 'Please select a project.';
    }

    if (goal.trim().length > 500) {
      nextErrors.goal = 'Sprint goal cannot exceed 500 characters.';
    }

    if (!startDate) {
      nextErrors.startDate = 'Start date is required.';
    }
    if (!endDate) {
      nextErrors.endDate = 'End date is required.';
    }
    if (startDate && endDate && new Date(endDate) <= new Date(startDate)) {
      nextErrors.endDate = 'End date must be after start date.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!validate()) return;

    onSubmit({
      name: name.trim(),
      goal: goal.trim(),
      project,
      status,
      startDate: new Date(`${startDate}T00:00:00.000Z`).toISOString(),
      endDate: new Date(`${endDate}T23:59:59.000Z`).toISOString(),
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      title={isEditing ? 'Edit Sprint' : 'Create Sprint'}
      onClose={onClose}
      size="md"
    >
      <form onSubmit={handleSubmit} noValidate className="form-stack">
        <div className="form-group">
          <label htmlFor="sprint-name" className="form-label">
            Sprint Name <span className="required-mark">*</span>
          </label>
          <input
            id="sprint-name"
            type="text"
            className={`input ${errors.name ? 'input-error' : ''}`}
            placeholder="e.g. Sprint 14 — Core Auth & SLA"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            autoFocus
          />
          {errors.name && <p className="field-error">{errors.name}</p>}
        </div>

        <div className="form-grid-2">
          <div className="form-group">
            <label htmlFor="sprint-project" className="form-label">
              Project <span className="required-mark">*</span>
            </label>
            <select
              id="sprint-project"
              className={`select ${errors.project ? 'input-error' : ''}`}
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              <option value="">Select a project</option>
              {projects.map((proj) => (
                <option key={proj._id} value={proj._id}>
                  {proj.name}
                </option>
              ))}
            </select>
            {errors.project && <p className="field-error">{errors.project}</p>}
          </div>

          <div className="form-group">
            <label htmlFor="sprint-status" className="form-label">
              Status
            </label>
            <select
              id="sprint-status"
              className="select"
              value={status}
              disabled={initialSprint?.status === 'completed'}
              onChange={(e) => setStatus(e.target.value)}
            >
              {availableStatuses.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-grid-2">
          <div className="form-group">
            <label htmlFor="sprint-start" className="form-label">
              Start Date <span className="required-mark">*</span>
            </label>
            <input
              id="sprint-start"
              type="date"
              className={`input ${errors.startDate ? 'input-error' : ''}`}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            {errors.startDate && <p className="field-error">{errors.startDate}</p>}
          </div>

          <div className="form-group">
            <label htmlFor="sprint-end" className="form-label">
              End Date <span className="required-mark">*</span>
            </label>
            <input
              id="sprint-end"
              type="date"
              className={`input ${errors.endDate ? 'input-error' : ''}`}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            {errors.endDate && <p className="field-error">{errors.endDate}</p>}
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="sprint-goal" className="form-label">
            Sprint Goal
          </label>
          <textarea
            id="sprint-goal"
            className={`textarea ${errors.goal ? 'input-error' : ''}`}
            rows={3}
            placeholder="Primary deliverable or milestone for this sprint..."
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={500}
          />
          {errors.goal && <p className="field-error">{errors.goal}</p>}
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting
              ? isEditing
                ? 'Saving...'
                : 'Creating...'
              : isEditing
                ? 'Save Changes'
                : 'Create Sprint'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
