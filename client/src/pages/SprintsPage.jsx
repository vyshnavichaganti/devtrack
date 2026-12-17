import { useState } from 'react';
import { getSprintById } from '../api/sprintApi';
import { Modal } from '../components/Modal';
import { SlaBadge } from '../components/SlaBadge';
import { PriorityBadge, StatusBadge } from '../components/StatusBadge';
import { SPRINT_STATUSES, SPRINT_STATUS_LABELS } from '../constants/issueOptions';
import { formatDate } from '../utils/dateFormat';

export function SprintsPage({
  sprints,
  projects,
  loading,
  error,
  onRetry,
  onNewSprint,
  onEditSprint,
  onUpdateSprintStatus,
  onDeleteSprint,
  onAddIssueToSprint,
  onViewIssue,
}) {
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [detailState, setDetailState] = useState({
    isOpen: false,
    loading: false,
    error: null,
    sprint: null,
  });

  const openSprintDetail = async (sprintId) => {
    setDetailState({ isOpen: true, loading: true, error: null, sprint: null });
    try {
      const res = await getSprintById(sprintId);
      setDetailState({ isOpen: true, loading: false, error: null, sprint: res.data });
    } catch (err) {
      setDetailState({ isOpen: true, loading: false, error: err.message, sprint: null });
    }
  };

  if (loading) {
    return <div className="state-box">Loading sprints...</div>;
  }

  if (error) {
    return (
      <div className="state-box state-error">
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const filteredSprints = sprints.filter((sprint) => {
    const matchesProject =
      !projectFilter || (sprint.project?._id || sprint.project) === projectFilter;
    const matchesStatus = !statusFilter || sprint.status === statusFilter;
    return matchesProject && matchesStatus;
  });

  const activeSprints = filteredSprints.filter((s) => s.status === 'active');

  return (
    <div className="page-stack">
      <div className="filter-bar">
        <div className="filter-field">
          <label htmlFor="sprint-filter-project" className="sr-only">
            Filter sprints by project
          </label>
          <select
            id="sprint-filter-project"
            className="select"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="">All Projects</option>
            {projects.map((proj) => (
              <option key={proj._id} value={proj._id}>
                {proj.name}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="sprint-filter-status" className="sr-only">
            Filter sprints by status
          </label>
          <select
            id="sprint-filter-status"
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            {SPRINT_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        {(projectFilter || statusFilter) && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setProjectFilter('');
              setStatusFilter('');
            }}
          >
            Reset
          </button>
        )}

        <div className="filter-spacer" />
        <button
          type="button"
          className="btn btn-primary"
          disabled={projects.length === 0}
          onClick={onNewSprint}
        >
          + New Sprint
        </button>
      </div>

      {activeSprints.length > 0 && (
        <section className="panel" aria-label="Active sprint summary">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Active Sprint Summary</h2>
              <p className="panel-subtitle">
                Live progress across currently running sprints
              </p>
            </div>
          </div>

          <div className="active-sprints-grid">
            {activeSprints.map((sprint) => {
              const p = sprint.progress || {};
              return (
                <div key={sprint._id} className="active-sprint-box">
                  <div className="sprint-card-top">
                    <div>
                      <span className="project-chip">
                        {sprint.project?.name || 'Project'}
                      </span>
                      <h3 className="sprint-active-title">{sprint.name}</h3>
                    </div>
                    <span className="badge badge-sprint-active">Active</span>
                  </div>
                  <div className="sprint-progress-meta">
                    <span>
                      {p.completedIssues || 0}/{p.totalIssues || 0} issues done
                    </span>
                    <strong>{p.completionPercentage || 0}%</strong>
                  </div>
                  <div className="bar-track" aria-hidden="true">
                    <div
                      className="bar-fill bar-fill-sprint"
                      style={{ width: `${p.completionPercentage || 0}%` }}
                    />
                  </div>
                  <div className="sprint-points-row">
                    <span>
                      Points: {p.completedStoryPoints || 0} / {p.totalStoryPoints || 0} pts
                    </span>
                    <span>
                      {formatDate(sprint.startDate)} – {formatDate(sprint.endDate)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {filteredSprints.length === 0 ? (
        <div className="state-box">
          <h2>No sprints found</h2>
          <p>
            {projects.length === 0
              ? 'Create a project first before planning sprints.'
              : 'Create a sprint to organize issues into time-boxed iterations.'}
          </p>
          {projects.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={onNewSprint}>
              + Create Sprint
            </button>
          )}
        </div>
      ) : (
        <div className="projects-grid">
          {filteredSprints.map((sprint) => {
            const p = sprint.progress || {};
            return (
              <article key={sprint._id} className="project-card">
                <div className="project-card-top">
                  <div>
                    <span className="project-chip">
                      {sprint.project?.name || 'Project'}
                    </span>
                    <h2 className="project-title sprint-title-gap">{sprint.name}</h2>
                    <p className="project-date">
                      {formatDate(sprint.startDate)} – {formatDate(sprint.endDate)}
                    </p>
                  </div>
                  <span className={`badge badge-sprint-${sprint.status}`}>
                    {SPRINT_STATUS_LABELS[sprint.status] || sprint.status}
                  </span>
                </div>

                <p className="project-description">
                  {sprint.goal || 'No sprint goal specified.'}
                </p>

                <div className="sprint-progress-block">
                  <div className="sprint-progress-meta">
                    <span>
                      {p.completedIssues || 0}/{p.totalIssues || 0} issues (
                      {p.remainingIssues || 0} left)
                    </span>
                    <strong>{p.completionPercentage || 0}%</strong>
                  </div>
                  <div className="bar-track" aria-hidden="true">
                    <div
                      className="bar-fill bar-fill-sprint"
                      style={{ width: `${p.completionPercentage || 0}%` }}
                    />
                  </div>
                  <div className="sprint-points-caption">
                    Story Points: {p.completedStoryPoints || 0} /{' '}
                    {p.totalStoryPoints || 0} pts
                  </div>
                </div>

                <div className="project-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openSprintDetail(sprint._id)}
                  >
                    View Issues
                  </button>
                  {sprint.status === 'planned' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onUpdateSprintStatus(sprint._id, 'active')}
                    >
                      Activate
                    </button>
                  )}
                  {sprint.status === 'active' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onUpdateSprintStatus(sprint._id, 'completed')}
                    >
                      Complete
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onEditSprint(sprint)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => onDeleteSprint(sprint)}
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={detailState.isOpen}
        title={detailState.sprint?.name || 'Sprint Details'}
        onClose={() =>
          setDetailState({ isOpen: false, loading: false, error: null, sprint: null })
        }
        size="md"
      >
        {detailState.loading ? (
          <div className="drawer-state">Loading sprint details...</div>
        ) : detailState.error ? (
          <div className="drawer-state drawer-state-error">{detailState.error}</div>
        ) : detailState.sprint ? (
          <div className="detail-stack">
            <p className="detail-description">
              {detailState.sprint.goal || 'No sprint goal provided.'}
            </p>
            <div className="detail-meta-grid">
              <div className="meta-box">
                <span className="meta-label">Status</span>
                <span className="meta-value">
                  {SPRINT_STATUS_LABELS[detailState.sprint.status]}
                </span>
              </div>
              <div className="meta-box">
                <span className="meta-label">Completion</span>
                <span className="meta-value">
                  {detailState.sprint.progress?.completedIssues || 0}/
                  {detailState.sprint.progress?.totalIssues || 0} (
                  {detailState.sprint.progress?.completionPercentage || 0}%)
                </span>
              </div>
              <div className="meta-box">
                <span className="meta-label">Story Points</span>
                <span className="meta-value">
                  {detailState.sprint.progress?.completedStoryPoints || 0}/
                  {detailState.sprint.progress?.totalStoryPoints || 0} pts
                </span>
              </div>
            </div>

            <div className="detail-section">
              <div className="detail-section-header">
                <h3>Sprint Issues ({detailState.sprint.issues?.length || 0})</h3>
                {detailState.sprint.status !== 'completed' && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const s = detailState.sprint;
                      setDetailState({
                        isOpen: false,
                        loading: false,
                        error: null,
                        sprint: null,
                      });
                      onAddIssueToSprint(s);
                    }}
                  >
                    + Add Issue
                  </button>
                )}
              </div>

              {!detailState.sprint.issues ||
              detailState.sprint.issues.length === 0 ? (
                <p className="empty-inline">No issues assigned to this sprint yet.</p>
              ) : (
                <ul className="detail-issue-list">
                  {detailState.sprint.issues.map((issue) => (
                    <li key={issue._id} className="detail-issue-item">
                      <div className="issue-title-row">
                        {issue.issueKey && (
                          <span className="issue-key-chip">{issue.issueKey}</span>
                        )}
                        <button
                          type="button"
                          className="table-title-btn"
                          onClick={() => {
                            setDetailState({
                              isOpen: false,
                              loading: false,
                              error: null,
                              sprint: null,
                            });
                            onViewIssue(issue);
                          }}
                        >
                          {issue.title}
                        </button>
                      </div>
                      <div className="detail-issue-badges">
                        {issue.storyPoints && (
                          <span className="points-chip">{issue.storyPoints} pts</span>
                        )}
                        <StatusBadge status={issue.status} />
                        <PriorityBadge priority={issue.priority} />
                        <SlaBadge sla={issue.sla} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
