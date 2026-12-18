import { useEffect, useRef, useState } from 'react';
import {
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  SLA_STATUSES,
} from '../constants/issueOptions';

const SEARCH_DEBOUNCE_MS = 300;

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
  const [searchInput, setSearchInput] = useState(filters.search);
  const lastPropSearchRef = useRef(filters.search);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (filters.search !== lastPropSearchRef.current) {
      lastPropSearchRef.current = filters.search;
      setSearchInput(filters.search);
    }
  }, [filters.search]);

  useEffect(() => {
    if (searchInput === filters.search) return undefined;

    const timer = window.setTimeout(() => {
      lastPropSearchRef.current = searchInput;
      onChangeRef.current('search', searchInput);
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [searchInput, filters.search]);

  const visibleSprints = filters.project
    ? sprints.filter((sp) => (sp.project?._id || sp.project) === filters.project)
    : sprints;

  const hasActiveFilters = Boolean(
    searchInput ||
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
          value={searchInput}
          maxLength={200}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && searchInput !== filters.search) {
              lastPropSearchRef.current = searchInput;
              onChange('search', searchInput);
            }
          }}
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
            {visibleSprints.map((sp) => (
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
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            lastPropSearchRef.current = '';
            setSearchInput('');
            onReset();
          }}
        >
          Reset
        </button>
      )}
    </div>
  );
}
