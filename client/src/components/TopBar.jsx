const VIEW_META = {
  dashboard: {
    title: 'Engineering Dashboard',
    subtitle: 'Real-time overview across projects, workload, and priority risk.',
  },
  projects: {
    title: 'Projects',
    subtitle: 'Organize repositories and track issue distribution per project.',
  },
  sprints: {
    title: 'Sprints',
    subtitle: 'Plan iterations, manage active sprints, and track story point progress.',
  },
  issues: {
    title: 'Issues',
    subtitle: 'Search, filter, paginate, and update engineering tasks.',
  },
  kanban: {
    title: 'Kanban Board',
    subtitle: 'Move issues across Todo, In Progress, and Done stages.',
  },
  analytics: {
    title: 'Engineering Analytics',
    subtitle: 'Resolution velocity, workload balance, sprint delivery, and SLA compliance.',
  },
};

export function TopBar({
  activeTab,
  onOpenMenu,
  onNewProject,
  onNewSprint,
  onNewIssue,
  hasProjects,
}) {
  const meta = VIEW_META[activeTab] || VIEW_META.dashboard;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="menu-toggle"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
        >
          ☰
        </button>
        <div>
          <h1 className="topbar-title">{meta.title}</h1>
          <p className="topbar-subtitle">{meta.subtitle}</p>
        </div>
      </div>

      <div className="topbar-actions">
        <button type="button" className="btn btn-secondary" onClick={onNewProject}>
          + New Project
        </button>
        {activeTab === 'sprints' && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onNewSprint}
            disabled={!hasProjects}
          >
            + New Sprint
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary"
          onClick={onNewIssue}
          disabled={!hasProjects}
          title={hasProjects ? 'Create a new issue' : 'Create a project first'}
        >
          + New Issue
        </button>
      </div>
    </header>
  );
}
