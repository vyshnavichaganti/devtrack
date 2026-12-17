import { useState } from 'react';
import { Modal } from './Modal';

export function ProjectFormModal({
  isOpen,
  initialProject,
  isSubmitting,
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(initialProject);
  const [name, setName] = useState(initialProject?.name || '');
  const [description, setDescription] = useState(initialProject?.description || '');
  const [errors, setErrors] = useState({});

  const validate = () => {
    const nextErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = 'Project name is required.';
    } else if (trimmedName.length < 2) {
      nextErrors.name = 'Project name must be at least 2 characters.';
    } else if (trimmedName.length > 100) {
      nextErrors.name = 'Project name cannot exceed 100 characters.';
    }

    if (description.trim().length > 1000) {
      nextErrors.description = 'Description cannot exceed 1000 characters.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!validate()) return;
    onSubmit({
      name: name.trim(),
      description: description.trim(),
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      title={isEditing ? 'Edit Project' : 'Create Project'}
      onClose={onClose}
      size="sm"
    >
      <form onSubmit={handleSubmit} noValidate className="form-stack">
        <div className="form-group">
          <label htmlFor="project-name" className="form-label">
            Project Name <span className="required-mark">*</span>
          </label>
          <input
            id="project-name"
            type="text"
            className={`input ${errors.name ? 'input-error' : ''}`}
            placeholder="e.g. DevTrack API"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            autoFocus
          />
          {errors.name && <p className="field-error">{errors.name}</p>}
        </div>

        <div className="form-group">
          <label htmlFor="project-description" className="form-label">
            Description
          </label>
          <textarea
            id="project-description"
            className={`textarea ${errors.description ? 'input-error' : ''}`}
            rows={4}
            placeholder="Brief scope, tech stack, or goals..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={1000}
          />
          {errors.description && <p className="field-error">{errors.description}</p>}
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
                : 'Create Project'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
