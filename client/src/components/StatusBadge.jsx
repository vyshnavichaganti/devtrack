import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/issueOptions';

export function StatusBadge({ status }) {
  return (
    <span className={`badge badge-status-${status}`}>
      <span className="badge-dot" aria-hidden="true" />
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  return (
    <span className={`badge badge-priority-${priority}`}>
      {PRIORITY_LABELS[priority] || priority}
    </span>
  );
}
