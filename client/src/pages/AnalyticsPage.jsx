import { useEffect, useState } from 'react';
import { getAnalytics } from '../api/analyticsApi';
import { PriorityBadge, StatusBadge } from '../components/StatusBadge';
import {
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  SPRINT_STATUS_LABELS,
} from '../constants/issueOptions';

const INITIAL_FILTERS = {
  project: '',
  sprint: '',
  startDate: '',
  endDate: '',
};

export function AnalyticsPage({ projects, sprints }) {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    getAnalytics(filters)
      .then((res) => {
        if (!cancelled) {
          setAnalytics(res.data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, refreshTick]);

  const updateFilter = (field, value) => {
    setLoading(true);
    setFilters((prev) => {
      if (field === 'project') {
        return { ...prev, project: value, sprint: '' };
      }
      return { ...prev, [field]: value };
    });
  };

  const resetFilters = () => {
    setLoading(true);
    setFilters(INITIAL_FILTERS);
  };

  const visibleSprints = filters.project
    ? sprints.filter((sp) => (sp.project?._id || sp.project) === filters.project)
    : sprints;

  const hasActiveFilters = Boolean(
    filters.project || filters.sprint || filters.startDate || filters.endDate
  );

  const issueStats = analytics?.issueStats;
  const resolution = analytics?.resolution;
  const workload = analytics?.workload;
  const sprintData = analytics?.sprints;
  const sla = analytics?.sla;

  const maxResHours = Math.max(
    1,
    ...ISSUE_PRIORITIES.map((p) => resolution?.byPriority?.[p.value] || 0)
  );
  const maxTrendVal = Math.max(
    1,
    ...(resolution?.trends || []).map((t) => Math.max(t.created, t.completed))
  );
  const maxWorkload = Math.max(
    1,
    ...(workload?.assignees || []).map((a) => a.total)
  );

  return (
    <div className="page-stack">
      <div className="filter-bar">
        <div className="filter-field">
          <label htmlFor="analytics-project" className="sr-only">
            Filter analytics by project
          </label>
          <select
            id="analytics-project"
            className="select"
            value={filters.project}
            onChange={(e) => updateFilter('project', e.target.value)}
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
          <label htmlFor="analytics-sprint" className="sr-only">
            Filter analytics by sprint
          </label>
          <select
            id="analytics-sprint"
            className="select"
            value={filters.sprint}
            onChange={(e) => updateFilter('sprint', e.target.value)}
          >
            <option value="">All Sprints</option>
            <option value="unassigned">Backlog (No Sprint)</option>
            {visibleSprints.map((sp) => (
              <option key={sp._id} value={sp._id}>
                {sp.name} ({sp.status})
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="analytics-start" className="sr-only">
            Start date
          </label>
          <input
            id="analytics-start"
            type="date"
            className="input"
            value={filters.startDate}
            max={filters.endDate || undefined}
            onChange={(e) => updateFilter('startDate', e.target.value)}
            aria-label="Analytics start date"
          />
        </div>

        <div className="filter-field">
          <label htmlFor="analytics-end" className="sr-only">
            End date
          </label>
          <input
            id="analytics-end"
            type="date"
            className="input"
            value={filters.endDate}
            min={filters.startDate || undefined}
            onChange={(e) => updateFilter('endDate', e.target.value)}
            aria-label="Analytics end date"
          />
        </div>

        {hasActiveFilters && (
          <button type="button" className="btn btn-ghost" onClick={resetFilters}>
            Reset
          </button>
        )}
      </div>

      {loading ? (
        <div className="state-box">Running MongoDB analytics aggregations...</div>
      ) : error ? (
        <div className="state-box state-error">
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setLoading(true);
              setRefreshTick((t) => t + 1);
            }}
          >
            Retry
          </button>
        </div>
      ) : !analytics ? null : (
        <>
          <section className="kpi-grid" aria-label="Analytics KPIs">
            <div className="kpi-card">
              <span className="kpi-label">Total Issues</span>
              <strong className="kpi-value">{issueStats.totalIssues}</strong>
              <span className="kpi-hint">
                {issueStats.openIssues} open · {issueStats.completedIssues} completed
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Avg Resolution Time</span>
              <strong className="kpi-value kpi-indigo">
                {resolution.averageHours !== null ? `${resolution.averageHours}h` : '—'}
              </strong>
              <span className="kpi-hint">
                {resolution.resolvedCount} resolved issue
                {resolution.resolvedCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">SLA Compliance</span>
              <strong className="kpi-value kpi-emerald">
                {sla.compliancePercentage !== null
                  ? `${sla.compliancePercentage}%`
                  : '—'}
              </strong>
              <span className="kpi-hint">
                {sla.met} met · {sla.breached} breached
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Sprint Story Points</span>
              <strong className="kpi-value">
                {sprintData.completedStoryPoints}/{sprintData.totalStoryPoints}
              </strong>
              <span className="kpi-hint">
                {sprintData.completedSprints}/{sprintData.totalSprints} sprints completed
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">Unassigned Issues</span>
              <strong className="kpi-value kpi-amber">{workload.unassignedCount}</strong>
              <span className="kpi-hint">
                Across {workload.assignees.length} workload bucket
                {workload.assignees.length === 1 ? '' : 's'}
              </span>
            </div>
          </section>

          <div className="dashboard-grid">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">Priority Distribution</h2>
                  <p className="panel-subtitle">Issues grouped by severity</p>
                </div>
              </div>

              {issueStats.totalIssues === 0 ? (
                <p className="empty-inline">No issues match the selected filters.</p>
              ) : (
                <div className="priority-bars">
                  {ISSUE_PRIORITIES.map(({ value }) => {
                    const count = issueStats.byPriority[value] || 0;
                    const pct = Math.round((count / issueStats.totalIssues) * 100);
                    return (
                      <div key={value} className="bar-row">
                        <div className="bar-meta">
                          <PriorityBadge priority={value} />
                          <span className="bar-count">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="bar-track" aria-hidden="true">
                          <div
                            className={`bar-fill bar-fill-${value}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">Status &amp; SLA Health</h2>
                  <p className="panel-subtitle">
                    Workflow stage breakdown and SLA risk distribution
                  </p>
                </div>
              </div>

              {issueStats.totalIssues === 0 ? (
                <p className="empty-inline">No issues match the selected filters.</p>
              ) : (
                <div className="analytics-split">
                  <div className="priority-bars">
                    {ISSUE_STATUSES.map(({ value }) => {
                      const count = issueStats.byStatus[value] || 0;
                      const pct = Math.round((count / issueStats.totalIssues) * 100);
                      return (
                        <div key={value} className="bar-row">
                          <div className="bar-meta">
                            <StatusBadge status={value} />
                            <span className="bar-count">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="bar-track" aria-hidden="true">
                            <div
                              className={`bar-fill bar-fill-status-${value}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="sla-summary-grid">
                    <div className="sla-stat-box">
                      <span className="sla-stat-label">On Track</span>
                      <strong>{sla.onTrack}</strong>
                    </div>
                    <div className="sla-stat-box sla-stat-warn">
                      <span className="sla-stat-label">At Risk</span>
                      <strong>{sla.atRisk}</strong>
                    </div>
                    <div className="sla-stat-box sla-stat-danger">
                      <span className="sla-stat-label">Breached</span>
                      <strong>{sla.breached}</strong>
                    </div>
                    <div className="sla-stat-box sla-stat-ok">
                      <span className="sla-stat-label">Met</span>
                      <strong>{sla.met}</strong>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>

          <div className="dashboard-grid">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">Resolution Time by Priority</h2>
                  <p className="panel-subtitle">
                    Average hours from creation to resolution
                  </p>
                </div>
              </div>

              {resolution.resolvedCount === 0 ? (
                <p className="empty-inline">
                  No resolved issues with valid timestamps in this scope.
                </p>
              ) : (
                <>
                  <div className="priority-bars">
                    {ISSUE_PRIORITIES.map(({ value }) => {
                      const hrs = resolution.byPriority[value];
                      const widthPct =
                        hrs !== null ? Math.round((hrs / maxResHours) * 100) : 0;
                      return (
                        <div key={value} className="bar-row">
                          <div className="bar-meta">
                            <PriorityBadge priority={value} />
                            <span className="bar-count">
                              {hrs !== null ? `${hrs}h avg` : 'No data'}
                            </span>
                          </div>
                          <div className="bar-track" aria-hidden="true">
                            <div
                              className={`bar-fill bar-fill-${value}`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {(resolution.fallbackUpdatedAtCount > 0 ||
                    resolution.excludedCount > 0) && (
                    <p className="analytics-footnote">
                      Historical note: {resolution.fallbackUpdatedAtCount} legacy
                      completed issue(s) used updatedAt fallback;{' '}
                      {resolution.excludedCount} excluded due to missing timestamps.
                    </p>
                  )}
                </>
              )}
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">Assignee Workload</h2>
                  <p className="panel-subtitle">Open vs completed issues per owner</p>
                </div>
              </div>

              {workload.assignees.length === 0 ? (
                <p className="empty-inline">No assignee workload data yet.</p>
              ) : (
                <div className="priority-bars">
                  {workload.assignees.map((row) => {
                    const openPct = Math.round((row.open / maxWorkload) * 100);
                    const donePct = Math.round((row.completed / maxWorkload) * 100);
                    return (
                      <div key={row.assignee} className="bar-row">
                        <div className="bar-meta">
                          <span className="workload-name">{row.assignee}</span>
                          <span className="bar-count">
                            {row.open} open · {row.completed} done ({row.total} total)
                          </span>
                        </div>
                        <div className="bar-track bar-track-stacked" aria-hidden="true">
                          <div
                            className="bar-fill bar-fill-sprint"
                            style={{ width: `${openPct}%` }}
                          />
                          <div
                            className="bar-fill bar-fill-status-done"
                            style={{ width: `${donePct}%` }}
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
                  <h2 className="panel-title">Creation vs Completion Trend</h2>
                  <p className="panel-subtitle">Daily issue throughput (UTC dates)</p>
                </div>
              </div>

              {resolution.trends.length === 0 ? (
                <p className="empty-inline">No trend activity in the selected range.</p>
              ) : (
                <div className="trend-chart-wrap">
                  <svg
                    className="trend-svg"
                    viewBox={`0 0 ${Math.max(320, resolution.trends.length * 56)} 150`}
                    role="img"
                    aria-label="Daily created vs completed issues chart"
                  >
                    {resolution.trends.slice(-14).map((pt, idx) => {
                      const xBase = 16 + idx * 52;
                      const createdH = Math.round((pt.created / maxTrendVal) * 95);
                      const completedH = Math.round((pt.completed / maxTrendVal) * 95);
                      return (
                        <g key={pt.date}>
                          <rect
                            x={xBase}
                            y={115 - createdH}
                            width="16"
                            height={createdH}
                            rx="3"
                            fill="#4f46e5"
                          >
                            <title>{`${pt.date}: ${pt.created} created`}</title>
                          </rect>
                          <rect
                            x={xBase + 19}
                            y={115 - completedH}
                            width="16"
                            height={completedH}
                            rx="3"
                            fill="#059669"
                          >
                            <title>{`${pt.date}: ${pt.completed} completed`}</title>
                          </rect>
                          <text
                            x={xBase + 17}
                            y="135"
                            textAnchor="middle"
                            fontSize="9"
                            fill="#64748b"
                          >
                            {pt.date.slice(5)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                  <div className="trend-legend">
                    <span>
                      <i className="legend-dot legend-created" /> Created
                    </span>
                    <span>
                      <i className="legend-dot legend-completed" /> Completed
                    </span>
                  </div>
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">Sprint Progress</h2>
                  <p className="panel-subtitle">
                    Completion and story-point delivery across sprints
                  </p>
                </div>
              </div>

              {sprintData.items.length === 0 ? (
                <p className="empty-inline">No sprints found for the active filter.</p>
              ) : (
                <div className="priority-bars">
                  {sprintData.items.map((sp) => (
                    <div key={sp._id} className="bar-row">
                      <div className="bar-meta">
                        <span>
                          <strong>{sp.name}</strong>{' '}
                          <span className="compact-sub">
                            ({sp.projectName} · {SPRINT_STATUS_LABELS[sp.status]})
                          </span>
                        </span>
                        <span className="bar-count">
                          {sp.completedIssues}/{sp.totalIssues} ({sp.completionPercentage}%) ·{' '}
                          {sp.completedStoryPoints}/{sp.totalStoryPoints} pts
                        </span>
                      </div>
                      <div className="bar-track" aria-hidden="true">
                        <div
                          className="bar-fill bar-fill-sprint"
                          style={{ width: `${sp.completionPercentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
