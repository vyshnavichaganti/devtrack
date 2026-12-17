import { FilterBar } from '../components/FilterBar';
import { SlaBadge } from '../components/SlaBadge';
import { PriorityBadge } from '../components/StatusBadge';
import { ISSUE_STATUSES } from '../constants/issueOptions';

export function KanbanPage({
  issues,
  projects,
  sprints = [],
  filters,
  loading,
  error,
  updatingIssueId,
  onFilterChange,
  onResetFilters,
  onRetry,
  onStatusChange,
  onViewIssue,
  onEditIssue,
  onDeleteIssue,
}) {
  return (
    <div className="page-stack">
      <FilterBar
        filters={filters}
        projects={projects}
        sprints={sprints}
        onChange={onFilterChange}
        onReset={onResetFilters}
        showStatusFilter={false}
        showSlaFilter
        showSprintFilter
      />

      {loading ? (
        <div className="state-box">Loading Kanban board...</div>
      ) : error ? (
        <div className="state-box state-error">
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : (
        <div className="kanban-board">
          {ISSUE_STATUSES.map((column) => {
            const columnIssues = issues.filter(
              (issue) => issue.status === column.value
            );

            return (
              <section
                key={column.value}
                className="kanban-column"
                aria-label={`${column.label} column`}
              >
                <header className="kanban-column-header">
                  <div className="kanban-column-title">
                    <span
                      className={`column-dot column-dot-${column.value}`}
                      aria-hidden="true"
                    />
                    <h2>{column.label}</h2>
                  </div>
                  <span className="count-pill">{columnIssues.length}</span>
                </header>

                <div className="kanban-cards">
                  {columnIssues.length === 0 ? (
                    <div className="kanban-empty">No {column.label.toLowerCase()} issues</div>
                  ) : (
                    columnIssues.map((issue) => (
                      <article key={issue._id} className="kanban-card">
                        <div className="kanban-card-top">
                          <div className="issue-title-row">
                            {issue.issueKey && (
                              <span className="issue-key-chip">{issue.issueKey}</span>
                            )}
                            <span className="project-chip">
                              {issue.project?.name || 'Unknown'}
                            </span>
                          </div>
                          <PriorityBadge priority={issue.priority} />
                        </div>

                        <h3 className="kanban-card-title">
                          <button
                            type="button"
                            className="table-title-btn"
                            onClick={() => onViewIssue(issue)}
                          >
                            {issue.title}
                          </button>
                        </h3>

                        <div className="kanban-card-assignee">
                          Assignee: <strong>{issue.assignee || 'Unassigned'}</strong>
                          {issue.storyPoints && (
                            <span className="points-chip points-chip-inline">
                              {issue.storyPoints} pts
                            </span>
                          )}
                        </div>
                        {issue.sprint?.name && (
                          <div className="kanban-card-sprint">
                            Sprint: <span className="sprint-chip">{issue.sprint.name}</span>
                          </div>
                        )}

                        {issue.sla && (
                          <div className="kanban-card-sla">
                            <SlaBadge sla={issue.sla} showCountdown />
                          </div>
                        )}

                        <div className="kanban-card-footer">
                          <select
                            aria-label={`Change status for ${issue.title}`}
                            className="select select-sm"
                            value={issue.status}
                            disabled={updatingIssueId === issue._id}
                            onChange={(e) => onStatusChange(issue._id, e.target.value)}
                          >
                            {ISSUE_STATUSES.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          <div className="kanban-card-actions">
                            <button
                              type="button"
                              className="btn-link"
                              onClick={() => onViewIssue(issue)}
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              className="btn-link"
                              onClick={() => onEditIssue(issue)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn-link btn-link-danger"
                              onClick={() => onDeleteIssue(issue)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
