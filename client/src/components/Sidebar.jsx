import { useEffect } from 'react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'projects', label: 'Projects' },
  { id: 'sprints', label: 'Sprints' },
  { id: 'issues', label: 'Issues' },
  { id: 'kanban', label: 'Kanban Board' },
  { id: 'analytics', label: 'Analytics' },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  projectCount,
  sprintCount,
  issueCount,
  health,
  healthLoading,
  onRefreshHealth,
  isOpen,
  onCloseMobile,
}) {
  const dbConnected = health?.database === 'connected';

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCloseMobile]);

  const getBadge = (id) => {
    if (id === 'projects') return projectCount;
    if (id === 'sprints') return sprintCount;
    if (id === 'issues') return issueCount;
    return null;
  };

  return (
    <>
      {isOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={onCloseMobile}
        />
      )}
      <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            DT
          </div>
          <div className="brand-copy">
            <div className="brand-name">DevTrack</div>
            <div className="brand-subtitle">Issue Tracker</div>
          </div>
          <button
            type="button"
            className="icon-button sidebar-close-btn"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            ✕
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const count = getBadge(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'nav-item-active' : ''}`}
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
              >
                <span>{item.label}</span>
                {count !== null && <span className="nav-count">{count}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="health-card">
            <div className="health-row">
              <span className="health-label">System Health</span>
              <button
                type="button"
                className="btn-link"
                onClick={onRefreshHealth}
                disabled={healthLoading}
              >
                {healthLoading ? 'Checking...' : 'Refresh'}
              </button>
            </div>
            <div className="health-status">
              <span
                className={`status-dot ${dbConnected ? 'dot-online' : 'dot-offline'}`}
                aria-hidden="true"
              />
              <span>
                {health
                  ? `API Online · DB ${health.database}`
                  : 'Checking API...'}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
