import { formatDate } from '../utils/dateFormat';

export function ProjectsPage({
  projects,
  issues,
  loading,
  error,
  onRetry,
  onNewProject,
  onViewProject,
  onEditProject,
  onDeleteProject,
}) {
  if (loading) {
    return <div className="state-box">Loading projects...</div>;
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

  if (projects.length === 0) {
    return (
      <div className="state-box">
        <h2>No projects yet</h2>
        <p>Create a project before logging and tracking engineering issues.</p>
        <button type="button" className="btn btn-primary" onClick={onNewProject}>
          + Create First Project
        </button>
      </div>
    );
  }

  const countsByProject = issues.reduce((acc, issue) => {
    const pid = issue.project?._id || issue.project;
    if (!pid) return acc;
    if (!acc[pid]) {
      acc[pid] = { total: 0, open: 0 };
    }
    acc[pid].total += 1;
    if (issue.status !== 'done') {
      acc[pid].open += 1;
    }
    return acc;
  }, {});

  return (
    <div className="projects-grid">
      {projects.map((project) => {
        const stats = countsByProject[project._id] || { total: 0, open: 0 };
        return (
          <article key={project._id} className="project-card">
            <div className="project-card-top">
              <div>
                <h2 className="project-title">{project.name}</h2>
                <p className="project-date">Updated {formatDate(project.updatedAt)}</p>
              </div>
              <span className="count-pill">
                {stats.total} {stats.total === 1 ? 'issue' : 'issues'}
              </span>
            </div>

            <p className="project-description">
              {project.description || 'No description provided.'}
            </p>

            <div className="project-meta-row">
              <span>{stats.open} active</span>
              <span>{stats.total - stats.open} completed</span>
            </div>

            <div className="project-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onViewProject(project)}
              >
                View
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onEditProject(project)}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={() => onDeleteProject(project)}
              >
                Delete
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
