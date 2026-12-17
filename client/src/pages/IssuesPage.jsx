import { FilterBar } from '../components/FilterBar';
import { SlaBadge } from '../components/SlaBadge';
import { PriorityBadge } from '../components/StatusBadge';
import { ISSUE_STATUSES } from '../constants/issueOptions';
import { formatDate } from '../utils/dateFormat';

export function IssuesPage({
  issues,
  pagination,
  projects,
  sprints = [],
  filters,
  loading,
  error,
  updatingIssueId,
  onFilterChange,
  onResetFilters,
  onPageChange,
  onLimitChange,
  onRetry,
  onNewIssue,
  onViewIssue,
  onEditIssue,
  onDeleteIssue,
  onStatusChange,
}) {
  return (
    <div className="page-stack">
      <FilterBar
        filters={filters}
        projects={projects}
        sprints={sprints}
        onChange={onFilterChange}
        onReset={onResetFilters}
        showStatusFilter
        showSlaFilter
        showSprintFilter
      />

      {loading ? (
        <div className="state-box">Loading issues...</div>
      ) : error ? (
        <div className="state-box state-error">
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : issues.length === 0 ? (
        <div className="state-box">
          <h2>No matching issues</h2>
          <p>
            {projects.length === 0
              ? 'Create a project first to start adding issues.'
              : 'Try adjusting your search or filters, or create a new issue.'}
          </p>
          {projects.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={onNewIssue}>
              + New Issue
            </button>
          )}
        </div>
      ) : (
        <div className="panel panel-flush">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Issue</th>
                  <th>Project / Sprint</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>SLA</th>
                  <th>Assignee</th>
                  <th>Updated</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) => (
                  <tr key={issue._id}>
                    <td>
                      <div className="issue-title-row">
                        {issue.issueKey && (
                          <span className="issue-key-chip">{issue.issueKey}</span>
                        )}
                        <button
                          type="button"
                          className="table-title-btn"
                          onClick={() => onViewIssue(issue)}
                        >
                          {issue.title}
                        </button>
                      </div>
                      {issue.description && (
                        <div className="issue-cell-desc">{issue.description}</div>
                      )}
                    </td>
                    <td>
                      <div className="cell-chips">
                        <span className="project-chip">
                          {issue.project?.name || 'Unknown'}
                        </span>
                        {issue.sprint?.name && (
                          <span className="sprint-chip">{issue.sprint.name}</span>
                        )}
                        {issue.storyPoints && (
                          <span className="points-chip">{issue.storyPoints} pts</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <select
                        aria-label={`Status for ${issue.title}`}
                        className={`select select-sm select-status-${issue.status}`}
                        value={issue.status}
                        disabled={updatingIssueId === issue._id}
                        onChange={(e) => onStatusChange(issue._id, e.target.value)}
                      >
                        {ISSUE_STATUSES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <PriorityBadge priority={issue.priority} />
                    </td>
                    <td>
                      <SlaBadge sla={issue.sla} showCountdown />
                    </td>
                    <td>{issue.assignee || 'Unassigned'}</td>
                    <td>{formatDate(issue.updatedAt)}</td>
                    <td className="col-actions">
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onViewIssue(issue)}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onEditIssue(issue)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => onDeleteIssue(issue)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pagination-bar">
            <div className="pagination-info">
              Showing {issues.length} of {pagination.total} issue
              {pagination.total === 1 ? '' : 's'}
            </div>

            <div className="pagination-controls">
              <label htmlFor="page-limit" className="limit-label">
                Per page:
              </label>
              <select
                id="page-limit"
                className="select select-sm"
                value={filters.limit}
                onChange={(e) => onLimitChange(Number(e.target.value))}
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
              </select>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!pagination.hasPrevPage}
                onClick={() => onPageChange(pagination.page - 1)}
              >
                Previous
              </button>

              <span className="page-indicator">
                Page {pagination.page} of {Math.max(1, pagination.totalPages)}
              </span>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!pagination.hasNextPage}
                onClick={() => onPageChange(pagination.page + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
