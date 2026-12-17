import { ISSUE_PRIORITIES } from '../constants/issueOptions';
import { SlaBadge } from '../components/SlaBadge';
import { PriorityBadge, StatusBadge } from '../components/StatusBadge';
import { formatDate, formatDateTime } from '../utils/dateFormat';

export function DashboardPage({
  projects,
  sprints = [],
  issues,
  totalIssuesCount,
  analytics,
  loading,
  error,
  onRetry,
  onNavigate,
  onNewProject,
  onNewIssue,
  onEditIssue,
}) {
  if (loading) {
    return <div className="state-box">Loading dashboard metrics...</div>;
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

  const todoCount = analytics?.issueStats?.byStatus?.todo ?? issues.filter((i) => i.status === 'todo').length;
  const inProgressCount = analytics?.issueStats?.byStatus?.['in-progress'] ?? issues.filter((i) => i.status === 'in-progress').length;
  const doneCount = analytics?.issueStats?.byStatus?.done ?? issues.filter((i) => i.status === 'done').length;
  const openCount = analytics?.issueStats?.openIssues ?? todoCount + inProgressCount;
  const highCount = analytics?.issueStats?.byPriority?.high ?? issues.filter((i) => i.priority === 'high').length;
  const criticalCount = analytics?.issueStats?.byPriority?.critical ?? issues.filter((i) => i.priority === 'critical').length;
  const highCriticalCount = highCount + criticalCount;
  const totalIssues = analytics?.issueStats?.totalIssues ?? totalIssuesCount ?? issues.length;

  // SLA metrics from MongoDB analytics (falling back cleanly if analytics is still loading)
  const atRiskCount = analytics?.sla?.atRisk ?? issues.filter((i) => i.sla?.status === 'at-risk').length;
  const breachedCount = analytics?.sla?.breached ?? issues.filter((i) => i.sla?.status === 'breached').length;
  const metCount = analytics?.sla?.met ?? issues.filter((i) => i.sla?.status === 'met').length;
  const onTrackCount = analytics?.sla?.onTrack ?? issues.filter((i) => i.sla?.status === 'on-track').length;
  const avgResolutionHours = analytics?.resolution?.averageHours ?? null;

  const complianceRate =
    analytics?.sla?.compliancePercentage !== undefined
      ? analytics.sla.compliancePercentage
      : metCount + breachedCount > 0
        ? Math.round((metCount / (metCount + breachedCount)) * 100)
        : null;

  const urgentSlaAlerts = issues
    .filter(
      (i) =>
        i.status !== 'done' &&
        (i.sla?.status === 'breached' ||
          i.sla?.status === 'at-risk' ||
          i.priority === 'critical')
    )
    .sort((a, b) => {
      const rank = { breached: 0, 'at-risk': 1, 'on-track': 2, met: 3 };
      return (rank[a.sla?.status] ?? 4) - (rank[b.sla?.status] ?? 4);
    })
    .slice(0, 5);

  const issueCountByProject = issues.reduce((acc, issue) => {
    const pid = issue.project?._id || issue.project;
    if (pid) {
      acc[pid] = (acc[pid] || 0) + 1;
    }
    return acc;
  }, {});

  const recentIssues = issues.slice(0, 5);
  const activeSprints = sprints.filter((s) => s.status === 'active');

  return (
    <div className="page-stack">
      <section className="kpi-grid" aria-label="Summary metrics">
        <div className="kpi-card">
          <span className="kpi-label">Total Projects</span>
          <strong className="kpi-value">{projects.length}</strong>
          <span className="kpi-hint">Active repositories</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Open Issues</span>
          <strong className="kpi-value">{openCount}</strong>
          <span className="kpi-hint">
            {totalIssues} total · {todoCount} todo · {inProgressCount} active
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Avg Resolution Time</span>
          <strong className="kpi-value kpi-indigo">
            {avgResolutionHours !== null ? `${avgResolutionHours}h` : '—'}
          </strong>
          <span className="kpi-hint">
            {doneCount} completed ·{' '}
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('analytics')}
            >
              View analytics
            </button>
          </span>
        </div>

        <div className="kpi-card kpi-card-warning">
          <span className="kpi-label">SLA At Risk</span>
          <strong className="kpi-value kpi-amber">{atRiskCount}</strong>
          <span className="kpi-hint">{onTrackCount} currently on track</span>
        </div>

        <div className="kpi-card kpi-card-alert">
          <span className="kpi-label">SLA Breached</span>
          <strong className="kpi-value kpi-rose">{breachedCount}</strong>
          <span className="kpi-hint">
            {highCriticalCount} high/critical ({criticalCount} critical)
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">SLA Compliance</span>
          <strong className="kpi-value kpi-emerald">
            {complianceRate !== null ? `${complianceRate}%` : '—'}
          </strong>
          <span className="kpi-hint">
            {metCount + breachedCount > 0
              ? `${metCount} met vs ${breachedCount} breached`
              : 'No SLA outcomes yet'}
          </span>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">SLA &amp; Critical Risk Watch</h2>
              <p className="panel-subtitle">
                Open breached, at-risk, and critical issues requiring attention
              </p>
            </div>
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('issues')}
            >
              View all issues
            </button>
          </div>

          {urgentSlaAlerts.length === 0 ? (
            <p className="empty-inline">
              No overdue, at-risk, or critical open issues.
            </p>
          ) : (
            <ul className="compact-list">
              {urgentSlaAlerts.map((issue) => (
                <li key={issue._id} className="compact-list-item">
                  <div className="alert-item-main">
                    <div className="issue-title-row">
                      {issue.issueKey && (
                        <span className="issue-key-chip">{issue.issueKey}</span>
                      )}
                      <button
                        type="button"
                        className="table-title-btn"
                        onClick={() => onEditIssue(issue)}
                      >
                        {issue.title}
                      </button>
                    </div>
                    <div className="compact-sub">
                      {issue.project?.name || 'Project'} · Due{' '}
                      {formatDateTime(issue.sla?.dueAt)}
                    </div>
                  </div>
                  <div className="alert-item-badges">
                    <PriorityBadge priority={issue.priority} />
                    <SlaBadge sla={issue.sla} showCountdown />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Priority Overview</h2>
              <p className="panel-subtitle">Distribution across severity levels</p>
            </div>
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('kanban')}
            >
              Open Kanban
            </button>
          </div>

          {issues.length === 0 ? (
            <div className="empty-inline">
              No issues recorded yet.{' '}
              {projects.length > 0 ? (
                <button type="button" className="btn-link" onClick={onNewIssue}>
                  Create your first issue
                </button>
              ) : (
                <button type="button" className="btn-link" onClick={onNewProject}>
                  Create a project first
                </button>
              )}
            </div>
          ) : (
            <div className="priority-bars">
              {ISSUE_PRIORITIES.map(({ value }) => {
                const count = issues.filter((i) => i.priority === value).length;
                const percent =
                  issues.length > 0 ? Math.round((count / issues.length) * 100) : 0;
                return (
                  <div key={value} className="bar-row">
                    <div className="bar-meta">
                      <PriorityBadge priority={value} />
                      <span className="bar-count">
                        {count} ({percent}%)
                      </span>
                    </div>
                    <div className="bar-track" aria-hidden="true">
                      <div
                        className={`bar-fill bar-fill-${value}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Active Sprints</h2>
              <p className="panel-subtitle">Iteration progress across projects</p>
            </div>
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('sprints')}
            >
              Manage sprints
            </button>
          </div>

          {activeSprints.length === 0 ? (
            <p className="empty-inline">
              No active sprints running.{' '}
              <button
                type="button"
                className="btn-link"
                onClick={() => onNavigate('sprints')}
              >
                Plan or activate a sprint
              </button>
            </p>
          ) : (
            <ul className="compact-list">
              {activeSprints.slice(0, 4).map((sp) => {
                const prog = sp.progress || {};
                return (
                  <li key={sp._id} className="compact-list-item compact-sprint-item">
                    <div className="sprint-dash-top">
                      <div>
                        <div className="compact-title">{sp.name}</div>
                        <div className="compact-sub">
                          {sp.project?.name || 'Project'} · {prog.completedIssues || 0}/
                          {prog.totalIssues || 0} issues ({prog.completedStoryPoints || 0}/
                          {prog.totalStoryPoints || 0} pts)
                        </div>
                      </div>
                      <span className="count-pill">
                        {prog.completionPercentage || 0}%
                      </span>
                    </div>
                    <div className="bar-track" aria-hidden="true">
                      <div
                        className="bar-fill bar-fill-sprint"
                        style={{ width: `${prog.completionPercentage || 0}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Projects Overview</h2>
              <p className="panel-subtitle">Issues linked per project</p>
            </div>
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('projects')}
            >
              Manage projects
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="empty-inline">
              No projects yet.{' '}
              <button type="button" className="btn-link" onClick={onNewProject}>
                Create your first project
              </button>
            </div>
          ) : (
            <ul className="compact-list">
              {projects.slice(0, 5).map((project) => (
                <li key={project._id} className="compact-list-item">
                  <div>
                    <div className="compact-title">{project.name}</div>
                    <div className="compact-sub">
                      Updated {formatDate(project.updatedAt)}
                    </div>
                  </div>
                  <span className="count-pill">
                    {issueCountByProject[project._id] || 0} issues
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Recent Issues</h2>
            <p className="panel-subtitle">Latest issues added to DevTrack</p>
          </div>
        </div>

        {recentIssues.length === 0 ? (
          <p className="empty-inline">No recent issues to display.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>SLA</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {recentIssues.map((issue) => (
                  <tr key={issue._id}>
                    <td>
                      <div className="issue-title-row">
                        {issue.issueKey && (
                          <span className="issue-key-chip">{issue.issueKey}</span>
                        )}
                        <button
                          type="button"
                          className="table-title-btn"
                          onClick={() => onEditIssue(issue)}
                        >
                          {issue.title}
                        </button>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={issue.status} />
                    </td>
                    <td>
                      <SlaBadge sla={issue.sla} showCountdown />
                    </td>
                    <td>{formatDate(issue.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
