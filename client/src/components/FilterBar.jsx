import {
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  SLA_STATUSES,
} from '../constants/issueOptions';

export function FilterBar({
  filters,
  projects,
  sprints = [],
  onChange,
  onReset,
  showStatusFilter = true,
  showSlaFilter = false,
  showSprintFilter = false,
}) {
  const hasActiveFilters = Boolean(
    filters.search ||
      filters.project ||
      (showSprintFilter && filters.sprint) ||
      (showStatusFilter && filters.status) ||
      filters.priority ||
      (showSlaFilter && filters.slaStatus)
  );

  return (
    <div className="filter-bar">
      <div className="filter-field filter-search">
        <label htmlFor="issue-search" className="sr-only">
          Search issues by ID or title
        </label>
        <input
          id="issue-search"
          type="search"
          className="input"
          placeholder="Search by ID (DEV-101) or title..."
          value={filters.search}
          onChange={(e) => onChange('search', e.target.value)}
        />
      </div>

      <div className="filter-field">
        <label htmlFor="filter-project" className="sr-only">
          Filter by project
        </label>
        <select
          id="filter-project"
          className="select"
          value={filters.project}
          onChange={(e) => onChange('project', e.target.value)}
        >
          <option value="">All Projects</option>
          {projects.map((proj) => (
            <option key={proj._id} value={proj._id}>
              {proj.name}
            </option>
          ))}
        </select>
      </div>

      {showSprintFilter && (
        <div className="filter-field">
          <label htmlFor="filter-sprint" className="sr-only">
            Filter by sprint
          </label>
          <select
            id="filter-sprint"
            className="select"
            value={filters.sprint || ''}
            onChange={(e) => onChange('sprint', e.target.value)}
          >
            <option value="">All Sprints</option>
            <option value="unassigned">Backlog (No Sprint)</option>
            {sprints.map((sp) => (
              <option key={sp._id} value={sp._id}>
                {sp.name} ({sp.status})
              </option>
            ))}
          </select>
        </div>
      )}

      {showStatusFilter && (
        <div className="filter-field">
          <label htmlFor="filter-status" className="sr-only">
            Filter by status
          </label>
          <select
            id="filter-status"
            className="select"
            value={filters.status}
            onChange={(e) => onChange('status', e.target.value)}
          >
            <option value="">All Statuses</option>
            {ISSUE_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="filter-field">
        <label htmlFor="filter-priority" className="sr-only">
          Filter by priority
        </label>
        <select
          id="filter-priority"
          className="select"
          value={filters.priority}
          onChange={(e) => onChange('priority', e.target.value)}
        >
          <option value="">All Priorities</option>
          {ISSUE_PRIORITIES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {showSlaFilter && (
        <div className="filter-field">
          <label htmlFor="filter-sla" className="sr-only">
            Filter by SLA status
          </label>
          <select
            id="filter-sla"
            className="select"
            value={filters.slaStatus || ''}
            onChange={(e) => onChange('slaStatus', e.target.value)}
          >
            <option value="">All SLA States</option>
            {SLA_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {hasActiveFilters && (
        <button type="button" className="btn btn-ghost" onClick={onReset}>
          Reset
        </button>
      )}
    </div>
  );
}
