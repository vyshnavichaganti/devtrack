import { useCallback, useEffect, useRef, useState } from 'react';
import { getAnalytics } from './api/analyticsApi';
import { getHealthStatus } from './api/healthApi';
import { createIssue, deleteIssue, getIssueById, getIssues, updateIssue } from './api/issueApi';
import {
  createProject,
  deleteProject,
  getProjects,
  updateProject,
} from './api/projectApi';
import {
  createSprint,
  deleteSprint,
  getSprints,
  updateSprint,
} from './api/sprintApi';
import { ConfirmDialog } from './components/ConfirmDialog';
import { IssueDetailDrawer } from './components/IssueDetailDrawer';
import { IssueFormModal } from './components/IssueFormModal';
import { ProjectDetailModal } from './components/ProjectDetailModal';
import { ProjectFormModal } from './components/ProjectFormModal';
import { Sidebar } from './components/Sidebar';
import { SprintFormModal } from './components/SprintFormModal';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { DashboardPage } from './pages/DashboardPage';
import { IssuesPage } from './pages/IssuesPage';
import { KanbanPage } from './pages/KanbanPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { SprintsPage } from './pages/SprintsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import './App.css';

const VALID_TABS = ['dashboard', 'projects', 'sprints', 'issues', 'kanban', 'analytics'];

const INITIAL_ISSUE_FILTERS = {
  search: '',
  project: '',
  sprint: '',
  status: '',
  priority: '',
  slaStatus: '',
  page: 1,
  limit: 10,
};

const INITIAL_KANBAN_FILTERS = {
  search: '',
  project: '',
  sprint: '',
  priority: '',
  slaStatus: '',
};

function getInitialTab() {
  const hash = window.location.hash.replace('#', '');
  return VALID_TABS.includes(hash) ? hash : 'dashboard';
}

function App() {
  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const [projects, setProjects] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [allIssues, setAllIssues] = useState([]);
  const [overviewAnalytics, setOverviewAnalytics] = useState(null);
  const [totalIssuesCount, setTotalIssuesCount] = useState(0);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState(null);

  const [issueFilters, setIssueFilters] = useState(INITIAL_ISSUE_FILTERS);
  const [pagedIssues, setPagedIssues] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [issuesLoading, setIssuesLoading] = useState(true);
  const [issuesError, setIssuesError] = useState(null);

  const [kanbanFilters, setKanbanFilters] = useState(INITIAL_KANBAN_FILTERS);
  const [kanbanIssues, setKanbanIssues] = useState([]);
  const [kanbanLoading, setKanbanLoading] = useState(true);
  const [kanbanError, setKanbanError] = useState(null);

  const [projectModal, setProjectModal] = useState({ isOpen: false, project: null });
  const [projectDetailModal, setProjectDetailModal] = useState({
    isOpen: false,
    project: null,
  });
  const [sprintModal, setSprintModal] = useState({ isOpen: false, sprint: null });
  const [issueModal, setIssueModal] = useState({
    isOpen: false,
    issue: null,
    defaultProjectId: '',
    defaultSprintId: '',
  });
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [drawerElevated, setDrawerElevated] = useState(false);
  const [activityRefreshToken, setActivityRefreshToken] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState({
    isOpen: false,
    type: null,
    item: null,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const overviewSeqRef = useRef(0);
  const pagedSeqRef = useRef(0);
  const kanbanSeqRef = useRef(0);
  const [updatingIssueId, setUpdatingIssueId] = useState(null);
  const [notice, setNotice] = useState(null);

  const showNotice = useCallback((type, message) => {
    setNotice({ type, message });
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    window.location.hash = tab;
  };

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const res = await getHealthStatus();
      setHealth(res);
    } catch {
      setHealth({ database: 'disconnected' });
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    const reqId = ++overviewSeqRef.current;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const [projectsRes, sprintsRes, issuesRes, analyticsRes] = await Promise.all([
        getProjects(),
        getSprints(),
        getIssues({ limit: 100 }),
        getAnalytics(),
      ]);
      if (reqId !== overviewSeqRef.current) return;
      setProjects(projectsRes.data || []);
      setSprints(sprintsRes.data || []);
      setAllIssues(issuesRes.data || []);
      setOverviewAnalytics(analyticsRes.data || null);
      setTotalIssuesCount(
        analyticsRes.data?.issueStats?.totalIssues ??
          issuesRes.pagination?.total ??
          issuesRes.data?.length ??
          0
      );
    } catch (err) {
      if (reqId !== overviewSeqRef.current) return;
      setOverviewError(err.message);
    } finally {
      if (reqId === overviewSeqRef.current) {
        setOverviewLoading(false);
      }
    }
  }, []);

  const loadPagedIssues = useCallback(async () => {
    const reqId = ++pagedSeqRef.current;
    setIssuesLoading(true);
    setIssuesError(null);
    try {
      const res = await getIssues(issueFilters);
      if (reqId !== pagedSeqRef.current) return;
      const list = res.data || [];
      if (
        list.length === 0 &&
        res.pagination &&
        res.pagination.totalPages > 0 &&
        issueFilters.page > res.pagination.totalPages
      ) {
        setIssueFilters((prev) => ({ ...prev, page: res.pagination.totalPages }));
        return;
      }
      setPagedIssues(list);
      if (res.pagination) {
        setPagination(res.pagination);
      }
    } catch (err) {
      if (reqId !== pagedSeqRef.current) return;
      setIssuesError(err.message);
    } finally {
      if (reqId === pagedSeqRef.current) {
        setIssuesLoading(false);
      }
    }
  }, [issueFilters]);

  const loadKanbanIssues = useCallback(async () => {
    const reqId = ++kanbanSeqRef.current;
    setKanbanLoading(true);
    setKanbanError(null);
    try {
      const res = await getIssues({ ...kanbanFilters, limit: 100 });
      if (reqId !== kanbanSeqRef.current) return;
      setKanbanIssues(res.data || []);
    } catch (err) {
      if (reqId !== kanbanSeqRef.current) return;
      setKanbanError(err.message);
    } finally {
      if (reqId === kanbanSeqRef.current) {
        setKanbanLoading(false);
      }
    }
  }, [kanbanFilters]);

  useEffect(() => {
    let cancelled = false;
    getHealthStatus()
      .then((res) => {
        if (!cancelled) setHealth(res);
      })
      .catch(() => {
        if (!cancelled) setHealth({ database: 'disconnected' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const reqId = ++overviewSeqRef.current;
    Promise.all([
      getProjects(),
      getSprints(),
      getIssues({ limit: 100 }),
      getAnalytics(),
    ])
      .then(([projectsRes, sprintsRes, issuesRes, analyticsRes]) => {
        if (cancelled || reqId !== overviewSeqRef.current) return;
        setProjects(projectsRes.data || []);
        setSprints(sprintsRes.data || []);
        setAllIssues(issuesRes.data || []);
        setOverviewAnalytics(analyticsRes.data || null);
        setTotalIssuesCount(
          analyticsRes.data?.issueStats?.totalIssues ??
            issuesRes.pagination?.total ??
            issuesRes.data?.length ??
            0
        );
        setOverviewError(null);
      })
      .catch((err) => {
        if (!cancelled && reqId === overviewSeqRef.current) {
          setOverviewError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled && reqId === overviewSeqRef.current) {
          setOverviewLoading(false);
        }
      });
    return () => {
      cancelled = true;
      overviewSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const reqId = ++pagedSeqRef.current;
    getIssues(issueFilters)
      .then((res) => {
        if (cancelled || reqId !== pagedSeqRef.current) return;
        const list = res.data || [];
        if (
          list.length === 0 &&
          res.pagination &&
          res.pagination.totalPages > 0 &&
          issueFilters.page > res.pagination.totalPages
        ) {
          setIssueFilters((prev) => ({ ...prev, page: res.pagination.totalPages }));
          return;
        }
        setPagedIssues(list);
        if (res.pagination) {
          setPagination(res.pagination);
        }
        setIssuesError(null);
      })
      .catch((err) => {
        if (!cancelled && reqId === pagedSeqRef.current) {
          setIssuesError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled && reqId === pagedSeqRef.current) {
          setIssuesLoading(false);
        }
      });
    return () => {
      cancelled = true;
      pagedSeqRef.current += 1;
    };
  }, [issueFilters]);

  useEffect(() => {
    let cancelled = false;
    const reqId = ++kanbanSeqRef.current;
    getIssues({ ...kanbanFilters, limit: 100 })
      .then((res) => {
        if (cancelled || reqId !== kanbanSeqRef.current) return;
        setKanbanIssues(res.data || []);
        setKanbanError(null);
      })
      .catch((err) => {
        if (!cancelled && reqId === kanbanSeqRef.current) {
          setKanbanError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled && reqId === kanbanSeqRef.current) {
          setKanbanLoading(false);
        }
      });
    return () => {
      cancelled = true;
      kanbanSeqRef.current += 1;
    };
  }, [kanbanFilters]);

  const refreshAllData = useCallback(async () => {
    await Promise.all([loadOverview(), loadPagedIssues(), loadKanbanIssues()]);
  }, [loadOverview, loadPagedIssues, loadKanbanIssues]);

  const handleProjectSubmit = async (payload) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (projectModal.project) {
        const res = await updateProject(projectModal.project._id, payload);
        showNotice('success', `Updated project "${res.data.name}".`);
        if (projectDetailModal.project?._id === res.data._id) {
          setProjectDetailModal((prev) => ({ ...prev, project: res.data }));
        }
      } else {
        const res = await createProject(payload);
        showNotice('success', `Created project "${res.data.name}".`);
      }
      setProjectModal({ isOpen: false, project: null });
      await refreshAllData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSprintSubmit = async (payload) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (sprintModal.sprint) {
        const res = await updateSprint(sprintModal.sprint._id, payload);
        showNotice('success', `Updated sprint "${res.data.name}".`);
      } else {
        const res = await createSprint(payload);
        showNotice('success', `Created sprint "${res.data.name}".`);
      }
      setSprintModal({ isOpen: false, sprint: null });
      await refreshAllData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSprintStatusUpdate = async (sprintId, nextStatus) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await updateSprint(sprintId, { status: nextStatus });
      showNotice('success', `Sprint "${res.data.name}" marked as ${nextStatus}.`);
      await refreshAllData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleIssueSubmit = async (payload) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (issueModal.issue) {
        const res = await updateIssue(issueModal.issue._id, payload);
        showNotice('success', `Updated issue "${res.data.title}".`);
        if (selectedIssue?._id === res.data._id) {
          setSelectedIssue(res.data);
          setActivityRefreshToken((n) => n + 1);
        }
      } else {
        const res = await createIssue(payload);
        showNotice('success', `Created issue "${res.data.title}".`);
      }
      setIssueModal({
        isOpen: false,
        issue: null,
        defaultProjectId: '',
        defaultSprintId: '',
      });
      await refreshAllData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleQuickStatusChange = async (issueId, nextStatus) => {
    setUpdatingIssueId(issueId);
    try {
      const res = await updateIssue(issueId, { status: nextStatus });
      showNotice('success', `Moved "${res.data.title}" to ${nextStatus}.`);
      if (selectedIssue?._id === res.data._id) {
        setSelectedIssue(res.data);
        setActivityRefreshToken((n) => n + 1);
      }
      await refreshAllData();
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setUpdatingIssueId(null);
    }
  };

  const handleConfirmDelete = async () => {
    const { type, item } = confirmDelete;
    if (!item || submittingRef.current) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (type === 'project') {
        await deleteProject(item._id);
        showNotice('success', `Deleted project "${item.name}".`);
        if (issueFilters.project === item._id) {
          setIssueFilters((prev) => ({ ...prev, project: '', page: 1 }));
        }
        if (kanbanFilters.project === item._id) {
          setKanbanFilters((prev) => ({ ...prev, project: '' }));
        }
      } else if (type === 'sprint') {
        await deleteSprint(item._id);
        showNotice('success', `Deleted sprint "${item.name}".`);
        if (issueFilters.sprint === item._id) {
          setIssueFilters((prev) => ({ ...prev, sprint: '', page: 1 }));
        }
        if (kanbanFilters.sprint === item._id) {
          setKanbanFilters((prev) => ({ ...prev, sprint: '' }));
        }
      } else {
        await deleteIssue(item._id);
        showNotice('success', `Deleted issue "${item.title}".`);
        if (selectedIssue?._id === item._id) {
          setSelectedIssue(null);
          setDrawerElevated(false);
        }
      }
      setConfirmDelete({ isOpen: false, type: null, item: null });
      await refreshAllData();
    } catch (err) {
      showNotice('error', err.message);
      setConfirmDelete({ isOpen: false, type: null, item: null });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const applyProjectAwareFilter = (prev, field, value) => {
    if (field !== 'project') {
      return { ...prev, [field]: value };
    }
    const keepSprint =
      !prev.sprint ||
      !value ||
      prev.sprint === 'unassigned' ||
      sprints.some(
        (sp) => sp._id === prev.sprint && (sp.project?._id || sp.project) === value
      );
    return { ...prev, project: value, sprint: keepSprint ? prev.sprint : '' };
  };

  const handleIssueFilterChange = (field, value) => {
    setIssuesLoading(true);
    setIssueFilters((prev) => ({
      ...applyProjectAwareFilter(prev, field, value),
      page: 1,
    }));
  };

  const handleKanbanFilterChange = (field, value) => {
    setKanbanLoading(true);
    setKanbanFilters((prev) => applyProjectAwareFilter(prev, field, value));
  };

  const openNewIssueModal = (defaultProjectId = '', defaultSprintId = '') => {
    setIssueModal({
      isOpen: true,
      issue: null,
      defaultProjectId,
      defaultSprintId,
    });
  };

  const handleInspectMatchedIssue = async (issueId) => {
    try {
      const res = await getIssueById(issueId);
      setDrawerElevated(true);
      setSelectedIssue(res.data);
    } catch (err) {
      showNotice('error', err.message || 'Unable to load matched issue.');
    }
  };

  const handleDrawerIssueUpdated = async (updatedIssue) => {
    if (!updatedIssue) return;
    setSelectedIssue(updatedIssue);
    setActivityRefreshToken((n) => n + 1);
    await refreshAllData();
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        projectCount={projects.length}
        sprintCount={sprints.length}
        issueCount={totalIssuesCount}
        health={health}
        healthLoading={healthLoading}
        onRefreshHealth={loadHealth}
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      <div className="app-main">
        <TopBar
          activeTab={activeTab}
          onOpenMenu={() => setSidebarOpen(true)}
          onNewProject={() => setProjectModal({ isOpen: true, project: null })}
          onNewSprint={() => setSprintModal({ isOpen: true, sprint: null })}
          onNewIssue={() => openNewIssueModal()}
          hasProjects={projects.length > 0}
        />

        <main className="main-content">
          <Toast notice={notice} onDismiss={() => setNotice(null)} />

          {activeTab === 'dashboard' && (
            <DashboardPage
              projects={projects}
              sprints={sprints}
              issues={allIssues}
              totalIssuesCount={totalIssuesCount}
              analytics={overviewAnalytics}
              loading={overviewLoading}
              error={overviewError}
              onRetry={loadOverview}
              onNavigate={handleSelectTab}
              onNewProject={() => setProjectModal({ isOpen: true, project: null })}
              onNewIssue={() => openNewIssueModal()}
              onEditIssue={(issue) => setSelectedIssue(issue)}
            />
          )}

          {activeTab === 'projects' && (
            <ProjectsPage
              projects={projects}
              issues={allIssues}
              loading={overviewLoading}
              error={overviewError}
              onRetry={loadOverview}
              onNewProject={() => setProjectModal({ isOpen: true, project: null })}
              onViewProject={(project) =>
                setProjectDetailModal({ isOpen: true, project })
              }
              onEditProject={(project) =>
                setProjectModal({ isOpen: true, project })
              }
              onDeleteProject={(project) =>
                setConfirmDelete({ isOpen: true, type: 'project', item: project })
              }
            />
          )}

          {activeTab === 'sprints' && (
            <SprintsPage
              sprints={sprints}
              projects={projects}
              loading={overviewLoading}
              error={overviewError}
              onRetry={loadOverview}
              onNewSprint={() => setSprintModal({ isOpen: true, sprint: null })}
              onEditSprint={(sprint) => setSprintModal({ isOpen: true, sprint })}
              onUpdateSprintStatus={handleSprintStatusUpdate}
              onDeleteSprint={(sprint) =>
                setConfirmDelete({ isOpen: true, type: 'sprint', item: sprint })
              }
              onAddIssueToSprint={(sp) =>
                openNewIssueModal(sp.project?._id || sp.project, sp._id)
              }
              onViewIssue={(issue) => setSelectedIssue(issue)}
            />
          )}

          {activeTab === 'issues' && (
            <IssuesPage
              issues={pagedIssues}
              pagination={pagination}
              projects={projects}
              sprints={sprints}
              filters={issueFilters}
              loading={issuesLoading}
              error={issuesError}
              updatingIssueId={updatingIssueId}
              onFilterChange={handleIssueFilterChange}
              onResetFilters={() => {
                setIssuesLoading(true);
                setIssueFilters(INITIAL_ISSUE_FILTERS);
              }}
              onPageChange={(page) => {
                setIssuesLoading(true);
                setIssueFilters((prev) => ({ ...prev, page }));
              }}
              onLimitChange={(limit) => {
                setIssuesLoading(true);
                setIssueFilters((prev) => ({ ...prev, limit, page: 1 }));
              }}
              onRetry={loadPagedIssues}
              onNewIssue={() => openNewIssueModal()}
              onViewIssue={(issue) => setSelectedIssue(issue)}
              onEditIssue={(issue) =>
                setIssueModal({
                  isOpen: true,
                  issue,
                  defaultProjectId: '',
                  defaultSprintId: '',
                })
              }
              onDeleteIssue={(issue) =>
                setConfirmDelete({ isOpen: true, type: 'issue', item: issue })
              }
              onStatusChange={handleQuickStatusChange}
            />
          )}

          {activeTab === 'kanban' && (
            <KanbanPage
              issues={kanbanIssues}
              projects={projects}
              sprints={sprints}
              filters={kanbanFilters}
              loading={kanbanLoading}
              error={kanbanError}
              updatingIssueId={updatingIssueId}
              onFilterChange={handleKanbanFilterChange}
              onResetFilters={() => {
                setKanbanLoading(true);
                setKanbanFilters(INITIAL_KANBAN_FILTERS);
              }}
              onRetry={loadKanbanIssues}
              onStatusChange={handleQuickStatusChange}
              onViewIssue={(issue) => setSelectedIssue(issue)}
              onEditIssue={(issue) =>
                setIssueModal({
                  isOpen: true,
                  issue,
                  defaultProjectId: '',
                  defaultSprintId: '',
                })
              }
              onDeleteIssue={(issue) =>
                setConfirmDelete({ isOpen: true, type: 'issue', item: issue })
              }
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsPage projects={projects} sprints={sprints} />
          )}
        </main>
      </div>

      {projectModal.isOpen && (
        <ProjectFormModal
          key={projectModal.project?._id || 'new-project'}
          isOpen={projectModal.isOpen}
          initialProject={projectModal.project}
          isSubmitting={isSubmitting}
          onClose={() => setProjectModal({ isOpen: false, project: null })}
          onSubmit={handleProjectSubmit}
        />
      )}

      <ProjectDetailModal
        isOpen={projectDetailModal.isOpen}
        project={projectDetailModal.project}
        issues={allIssues}
        onClose={() => setProjectDetailModal({ isOpen: false, project: null })}
        onEditProject={(project) => {
          setProjectDetailModal({ isOpen: false, project: null });
          setProjectModal({ isOpen: true, project });
        }}
        onAddIssueForProject={(projectId) => {
          setProjectDetailModal({ isOpen: false, project: null });
          openNewIssueModal(projectId);
        }}
      />

      {sprintModal.isOpen && (
        <SprintFormModal
          key={sprintModal.sprint?._id || 'new-sprint'}
          isOpen={sprintModal.isOpen}
          initialSprint={sprintModal.sprint}
          projects={projects}
          isSubmitting={isSubmitting}
          onClose={() => setSprintModal({ isOpen: false, sprint: null })}
          onSubmit={handleSprintSubmit}
        />
      )}

      {issueModal.isOpen && (
        <IssueFormModal
          key={
            issueModal.issue?._id ||
            issueModal.defaultSprintId ||
            issueModal.defaultProjectId ||
            'new-issue'
          }
          isOpen={issueModal.isOpen}
          initialIssue={issueModal.issue}
          defaultProjectId={issueModal.defaultProjectId}
          defaultSprintId={issueModal.defaultSprintId}
          projects={projects}
          sprints={sprints}
          isSubmitting={isSubmitting}
          disableEscape={confirmDelete.isOpen || Boolean(selectedIssue && drawerElevated)}
          onClose={() =>
            setIssueModal({
              isOpen: false,
              issue: null,
              defaultProjectId: '',
              defaultSprintId: '',
            })
          }
          onSubmit={handleIssueSubmit}
          onInspectIssue={handleInspectMatchedIssue}
        />
      )}

      <ConfirmDialog
        isOpen={confirmDelete.isOpen}
        title={
          confirmDelete.type === 'project'
            ? 'Delete Project'
            : confirmDelete.type === 'sprint'
              ? 'Delete Sprint'
              : 'Delete Issue'
        }
        message={
          confirmDelete.type === 'project'
            ? `Delete "${confirmDelete.item?.name}"? Projects with existing issues or sprints cannot be deleted.`
            : confirmDelete.type === 'sprint'
              ? `Delete "${confirmDelete.item?.name}"? Sprints with assigned issues cannot be deleted.`
              : `Are you sure you want to permanently delete "${confirmDelete.item?.title}"?`
        }
        isSubmitting={isSubmitting}
        elevated={Boolean(selectedIssue)}
        onCancel={() =>
          setConfirmDelete({ isOpen: false, type: null, item: null })
        }
        onConfirm={handleConfirmDelete}
      />

      {selectedIssue && (
        <IssueDetailDrawer
          key={selectedIssue._id}
          issue={selectedIssue}
          refreshToken={activityRefreshToken}
          updatingIssueId={updatingIssueId}
          elevated={drawerElevated}
          disableEscape={confirmDelete.isOpen}
          onClose={() => {
            setSelectedIssue(null);
            setDrawerElevated(false);
          }}
          onStatusChange={handleQuickStatusChange}
          onEditIssue={(issue) => {
            setDrawerElevated(false);
            setIssueModal({
              isOpen: true,
              issue,
              defaultProjectId: '',
              defaultSprintId: '',
            });
          }}
          onDeleteIssue={(issue) =>
            setConfirmDelete({ isOpen: true, type: 'issue', item: issue })
          }
          onIssueUpdated={handleDrawerIssueUpdated}
          onNotify={showNotice}
        />
      )}
    </div>
  );
}

export default App;
