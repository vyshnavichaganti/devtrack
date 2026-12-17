import { formatDate } from '../utils/dateFormat';
import { Modal } from './Modal';
import { PriorityBadge, StatusBadge } from './StatusBadge';

export function ProjectDetailModal({
  project,
  issues,
  isOpen,
  onClose,
  onEditProject,
  onAddIssueForProject,
}) {
  if (!project) return null;

  const projectIssues = issues.filter(
    (issue) => (issue.project?._id || issue.project) === project._id
  );
  const todoCount = projectIssues.filter((i) => i.status === 'todo').length;
  const inProgressCount = projectIssues.filter((i) => i.status === 'in-progress').length;
  const doneCount = projectIssues.filter((i) => i.status === 'done').length;

  return (
    <Modal isOpen={isOpen} title={project.name} onClose={onClose} size="md">
      <div className="detail-stack">
        <p className="detail-description">
          {project.description || 'No description provided for this project.'}
        </p>

        <div className="detail-meta-grid">
          <div className="meta-box">
            <span className="meta-label">Created</span>
            <span className="meta-value">{formatDate(project.createdAt)}</span>
          </div>
          <div className="meta-box">
            <span className="meta-label">Last Updated</span>
            <span className="meta-value">{formatDate(project.updatedAt)}</span>
          </div>
          <div className="meta-box">
            <span className="meta-label">Issues</span>
            <span className="meta-value">
              {projectIssues.length} ({todoCount} todo · {inProgressCount} active ·{' '}
              {doneCount} done)
            </span>
          </div>
        </div>

        <div className="detail-section">
          <div className="detail-section-header">
            <h3>Associated Issues ({projectIssues.length})</h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onAddIssueForProject(project._id)}
            >
              + Add Issue
            </button>
          </div>

          {projectIssues.length === 0 ? (
            <p className="empty-inline">No issues linked to this project yet.</p>
          ) : (
            <ul className="detail-issue-list">
              {projectIssues.map((issue) => (
                <li key={issue._id} className="detail-issue-item">
                  <div className="issue-title-row">
                    {issue.issueKey && (
                      <span className="issue-key-chip">{issue.issueKey}</span>
                    )}
                    <div className="detail-issue-title">{issue.title}</div>
                  </div>
                  <div className="detail-issue-badges">
                    <StatusBadge status={issue.status} />
                    <PriorityBadge priority={issue.priority} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onEditProject(project)}
          >
            Edit Project
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
