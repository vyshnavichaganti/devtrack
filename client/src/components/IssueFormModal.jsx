import { useEffect, useRef, useState } from 'react';
import { checkIssueDuplicates } from '../api/issueApi';
import {
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  SLA_POLICY_HOURS,
  STORY_POINT_OPTIONS,
} from '../constants/issueOptions';
import { toDateTimeLocalValue } from '../utils/dateFormat';
import { Modal } from './Modal';
import { PriorityBadge, StatusBadge } from './StatusBadge';
import { TriagePanel } from './TriagePanel';

export function IssueFormModal({
  isOpen,
  initialIssue,
  defaultProjectId,
  defaultSprintId,
  projects,
  sprints = [],
  isSubmitting,
  disableEscape = false,
  onClose,
  onSubmit,
  onInspectIssue,
}) {
  const isEditing = Boolean(initialIssue);
  const [title, setTitle] = useState(initialIssue?.title || '');
  const [description, setDescription] = useState(initialIssue?.description || '');
  const [status, setStatus] = useState(initialIssue?.status || 'todo');
  const [priority, setPriority] = useState(initialIssue?.priority || 'medium');
  const [assignee, setAssignee] = useState(initialIssue?.assignee || '');
  const [project, setProject] = useState(
    initialIssue?.project?._id ||
      initialIssue?.project ||
      defaultProjectId ||
      projects[0]?._id ||
      ''
  );
  const [sprint, setSprint] = useState(
    initialIssue?.sprint?._id || initialIssue?.sprint || defaultSprintId || ''
  );
  const [storyPoints, setStoryPoints] = useState(
    initialIssue?.storyPoints ? String(initialIssue.storyPoints) : ''
  );
  const [dueDate, setDueDate] = useState(
    toDateTimeLocalValue(initialIssue?.dueDate)
  );
  const [stepsToReproduce, setStepsToReproduce] = useState(
    initialIssue?.stepsToReproduce || ''
  );
  const [expectedBehavior, setExpectedBehavior] = useState(
    initialIssue?.expectedBehavior || ''
  );
  const [actualBehavior, setActualBehavior] = useState(
    initialIssue?.actualBehavior || ''
  );
  const [browser, setBrowser] = useState(initialIssue?.environment?.browser || '');
  const [operatingSystem, setOperatingSystem] = useState(
    initialIssue?.environment?.operatingSystem || ''
  );
  const [device, setDevice] = useState(initialIssue?.environment?.device || '');
  const [appVersion, setAppVersion] = useState(
    initialIssue?.environment?.appVersion || ''
  );
  const [errors, setErrors] = useState({});

  const [dupState, setDupState] = useState({
    loading: false,
    error: '',
    checked: false,
    matches: [],
  });
  const [inspectingId, setInspectingId] = useState(null);
  const lastDupSignatureRef = useRef('');
  const dupRequestSeqRef = useRef(0);

  const excludeIssueId = initialIssue?._id || null;
  const trimmedTitleForDup = title.trim();
  const trimmedDescForDup = description.trim();
  const hasEnoughDupInput =
    trimmedTitleForDup.length >= 3 || trimmedDescForDup.length >= 10;

  useEffect(() => {
    if (!isOpen || !hasEnoughDupInput) {
      lastDupSignatureRef.current = '';
      dupRequestSeqRef.current += 1;
      return undefined;
    }

    const signature = `${trimmedTitleForDup}::${trimmedDescForDup}::${project || ''}::${excludeIssueId || ''}`;
    if (signature === lastDupSignatureRef.current) {
      return undefined;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const seq = dupRequestSeqRef.current + 1;
      dupRequestSeqRef.current = seq;
      setDupState((prev) => ({ ...prev, loading: true, error: '' }));

      try {
        const res = await checkIssueDuplicates({
          title: trimmedTitleForDup,
          description: trimmedDescForDup,
          project: project || null,
          excludeIssueId,
          limit: 5,
        });
        if (!cancelled && dupRequestSeqRef.current === seq) {
          lastDupSignatureRef.current = signature;
          setDupState({
            loading: false,
            error: '',
            checked: true,
            matches: res.data?.possibleMatches || [],
          });
        }
      } catch (err) {
        if (!cancelled && dupRequestSeqRef.current === seq) {
          setDupState((prev) => ({
            ...prev,
            loading: false,
            error: err.message || 'Unable to check possible duplicates right now.',
            checked: true,
          }));
        }
      }
    }, 550);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isOpen,
    hasEnoughDupInput,
    trimmedTitleForDup,
    trimmedDescForDup,
    project,
    excludeIssueId,
  ]);

  const dupLoading = hasEnoughDupInput && dupState.loading;
  const dupError = hasEnoughDupInput ? dupState.error : '';
  const dupChecked = hasEnoughDupInput && dupState.checked;
  const dupMatches = hasEnoughDupInput ? dupState.matches : [];

  const handleOpenMatch = async (issueId) => {
    if (!onInspectIssue || inspectingId) return;
    setInspectingId(issueId);
    try {
      await onInspectIssue(issueId);
    } finally {
      setInspectingId(null);
    }
  };

  const availableSprints = sprints.filter((sp) => {
    const sprintProjectId = sp.project?._id || sp.project;
    if (sprintProjectId !== project) return false;
    return sp.status !== 'completed' || sp._id === sprint;
  });

  const handleProjectChange = (nextProjectId) => {
    setProject(nextProjectId);
    const matchesSelected = sprints.some(
      (sp) => sp._id === sprint && (sp.project?._id || sp.project) === nextProjectId
    );
    if (!matchesSelected) {
      setSprint('');
    }
  };

  const validate = () => {
    const nextErrors = {};
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      nextErrors.title = 'Issue title is required.';
    } else if (trimmedTitle.length < 2) {
      nextErrors.title = 'Issue title must be at least 2 characters.';
    } else if (trimmedTitle.length > 200) {
      nextErrors.title = 'Issue title cannot exceed 200 characters.';
    }

    if (!project) {
      nextErrors.project = 'Please select a project.';
    }

    if (description.trim().length > 2000) {
      nextErrors.description = 'Description cannot exceed 2000 characters.';
    }

    if (assignee.trim().length > 100) {
      nextErrors.assignee = 'Assignee name cannot exceed 100 characters.';
    }

    if (dueDate && Number.isNaN(new Date(dueDate).getTime())) {
      nextErrors.dueDate = 'Please enter a valid due date.';
    }

    if (stepsToReproduce.trim().length > 3000) {
      nextErrors.stepsToReproduce = 'Steps to reproduce cannot exceed 3000 characters.';
    }

    if (expectedBehavior.trim().length > 2000) {
      nextErrors.expectedBehavior = 'Expected behaviour cannot exceed 2000 characters.';
    }

    if (actualBehavior.trim().length > 2000) {
      nextErrors.actualBehavior = 'Actual behaviour cannot exceed 2000 characters.';
    }

    if (browser.trim().length > 100) {
      nextErrors.browser = 'Browser cannot exceed 100 characters.';
    }

    if (operatingSystem.trim().length > 100) {
      nextErrors.operatingSystem = 'Operating system cannot exceed 100 characters.';
    }

    if (device.trim().length > 100) {
      nextErrors.device = 'Device cannot exceed 100 characters.';
    }

    if (appVersion.trim().length > 50) {
      nextErrors.appVersion = 'App version cannot exceed 50 characters.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!validate()) return;

    const payload = {
      title: title.trim(),
      description: description.trim(),
      status,
      priority,
      assignee: assignee.trim(),
      project,
      sprint: sprint || null,
      storyPoints: storyPoints ? Number(storyPoints) : null,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
      stepsToReproduce: stepsToReproduce.trim(),
      expectedBehavior: expectedBehavior.trim(),
      actualBehavior: actualBehavior.trim(),
      environment: {
        browser: browser.trim(),
        operatingSystem: operatingSystem.trim(),
        device: device.trim(),
        appVersion: appVersion.trim(),
      },
    };

    onSubmit(payload);
  };

  const policyHours = SLA_POLICY_HOURS[priority] || SLA_POLICY_HOURS.medium;

  return (
    <Modal
      isOpen={isOpen}
      title={isEditing ? 'Edit Issue' : 'Create Issue'}
      onClose={onClose}
      size="md"
      disableEscape={disableEscape}
    >
      <form onSubmit={handleSubmit} noValidate className="form-stack">
        <div className="form-group">
          <label htmlFor="issue-title" className="form-label">
            Title <span className="required-mark">*</span>
          </label>
          <input
            id="issue-title"
            type="text"
            className={`input ${errors.title ? 'input-error' : ''}`}
            placeholder="e.g. Fix token refresh race condition"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            autoFocus
          />
          {errors.title && <p className="field-error">{errors.title}</p>}
        </div>

        <div className="form-grid-2">
          <div className="form-group">
            <label htmlFor="issue-project" className="form-label">
              Project <span className="required-mark">*</span>
            </label>
            <select
              id="issue-project"
              className={`select ${errors.project ? 'input-error' : ''}`}
              value={project}
              onChange={(e) => handleProjectChange(e.target.value)}
            >
              <option value="">Select a project</option>
              {projects.map((proj) => (
                <option key={proj._id} value={proj._id}>
                  {proj.name}
                </option>
              ))}
            </select>
            {errors.project && <p className="field-error">{errors.project}</p>}
          </div>

          <div className="form-group">
            <label htmlFor="issue-assignee" className="form-label">
              Assignee
            </label>
            <input
              id="issue-assignee"
              type="text"
              className={`input ${errors.assignee ? 'input-error' : ''}`}
              placeholder="e.g. Asha, Unassigned"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              maxLength={100}
            />
            {errors.assignee && <p className="field-error">{errors.assignee}</p>}
          </div>
        </div>

        <div className="form-grid-2">
          <div className="form-group">
            <label htmlFor="issue-sprint" className="form-label">
              Sprint
            </label>
            <select
              id="issue-sprint"
              className="select"
              value={sprint}
              onChange={(e) => setSprint(e.target.value)}
            >
              <option value="">Backlog (No Sprint)</option>
              {availableSprints.map((sp) => (
                <option key={sp._id} value={sp._id}>
                  {sp.name} ({sp.status})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="issue-story-points" className="form-label">
              Story Points
            </label>
            <select
              id="issue-story-points"
              className="select"
              value={storyPoints}
              onChange={(e) => setStoryPoints(e.target.value)}
            >
              <option value="">Unestimated</option>
              {STORY_POINT_OPTIONS.map((pts) => (
                <option key={pts} value={String(pts)}>
                  {pts} {pts === 1 ? 'point' : 'points'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-grid-2">
          <div className="form-group">
            <label htmlFor="issue-status" className="form-label">
              Status
            </label>
            <select
              id="issue-status"
              className="select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {ISSUE_STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="issue-priority" className="form-label">
              Priority
            </label>
            <select
              id="issue-priority"
              className="select"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              {ISSUE_PRIORITIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-group">
          <div className="label-row">
            <label htmlFor="issue-due-date" className="form-label">
              Custom Due Date (Optional)
            </label>
            {dueDate && (
              <button
                type="button"
                className="btn-link"
                onClick={() => setDueDate('')}
              >
                Use policy SLA
              </button>
            )}
          </div>
          <input
            id="issue-due-date"
            type="datetime-local"
            className={`input ${errors.dueDate ? 'input-error' : ''}`}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <p className="field-hint">
            Leave blank to apply automatic {priority} SLA policy ({policyHours}h from creation).
          </p>
          {errors.dueDate && <p className="field-error">{errors.dueDate}</p>}
        </div>

        <div className="form-group">
          <label htmlFor="issue-description" className="form-label">
            Description
          </label>
          <textarea
            id="issue-description"
            className={`textarea ${errors.description ? 'input-error' : ''}`}
            rows={4}
            placeholder="General summary or technical context..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
          />
          {errors.description && <p className="field-error">{errors.description}</p>}
        </div>

        {(dupLoading || dupError || dupChecked) && (
          <section className="duplicate-panel" aria-label="Possible Matching Issues">
            <div className="duplicate-header">
              <div>
                <h3 className="duplicate-title">Possible Existing Matches</h3>
                <p className="duplicate-subtitle">
                  Rule-based text similarity (Jaccard overlap) — review or continue creating normally
                </p>
              </div>
              {dupLoading && <span className="duplicate-status">Checking...</span>}
            </div>

            {dupError && <p className="field-error">{dupError}</p>}

            {!dupLoading && !dupError && dupChecked && dupMatches.length === 0 && (
              <p className="empty-inline">
                No close existing matches found above the similarity threshold.
              </p>
            )}

            {dupMatches.length > 0 && (
              <ul className="duplicate-list">
                {dupMatches.map((match) => (
                  <li key={match._id} className="duplicate-item">
                    <div className="duplicate-item-top">
                      <div className="issue-title-row">
                        {match.issueKey && (
                          <span className="issue-key-chip">{match.issueKey}</span>
                        )}
                        <button
                          type="button"
                          className="table-title-btn"
                          onClick={() => handleOpenMatch(match._id)}
                          disabled={inspectingId === match._id}
                        >
                          {match.title}
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleOpenMatch(match._id)}
                        disabled={inspectingId === match._id}
                      >
                        {inspectingId === match._id ? 'Opening...' : 'Open Issue'}
                      </button>
                    </div>

                    {match.descriptionPreview && (
                      <p className="duplicate-preview">{match.descriptionPreview}</p>
                    )}

                    <div className="duplicate-badges">
                      <span className="similarity-pill">
                        {Math.round(match.similarity * 100)}% similar
                      </span>
                      <StatusBadge status={match.status} />
                      <PriorityBadge priority={match.priority} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="bug-report-section" aria-label="Bug Report Details">
          <div className="bug-report-header">
            <div>
              <h3 className="bug-report-title">Bug Report Details</h3>
              <p className="bug-report-subtitle">
                Optional structured reproduction and environment context
              </p>
            </div>
            <span className="bug-report-badge">Optional</span>
          </div>

          <div className="form-group">
            <label htmlFor="issue-steps-reproduce" className="form-label">
              Steps to reproduce
            </label>
            <textarea
              id="issue-steps-reproduce"
              className={`textarea ${errors.stepsToReproduce ? 'input-error' : ''}`}
              rows={3}
              placeholder="1. Navigate to...&#10;2. Submit the form...&#10;3. Observe error"
              value={stepsToReproduce}
              onChange={(e) => setStepsToReproduce(e.target.value)}
              maxLength={3000}
            />
            {errors.stepsToReproduce && (
              <p className="field-error">{errors.stepsToReproduce}</p>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="issue-expected-behavior" className="form-label">
              Expected behaviour
            </label>
            <textarea
              id="issue-expected-behavior"
              className={`textarea ${errors.expectedBehavior ? 'input-error' : ''}`}
              rows={2}
              placeholder="What should happen when steps are followed..."
              value={expectedBehavior}
              onChange={(e) => setExpectedBehavior(e.target.value)}
              maxLength={2000}
            />
            {errors.expectedBehavior && (
              <p className="field-error">{errors.expectedBehavior}</p>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="issue-actual-behavior" className="form-label">
              Actual behaviour
            </label>
            <textarea
              id="issue-actual-behavior"
              className={`textarea ${errors.actualBehavior ? 'input-error' : ''}`}
              rows={2}
              placeholder="What actually occurred instead..."
              value={actualBehavior}
              onChange={(e) => setActualBehavior(e.target.value)}
              maxLength={2000}
            />
            {errors.actualBehavior && (
              <p className="field-error">{errors.actualBehavior}</p>
            )}
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label htmlFor="issue-env-browser" className="form-label">
                Browser
              </label>
              <input
                id="issue-env-browser"
                type="text"
                className={`input ${errors.browser ? 'input-error' : ''}`}
                placeholder="e.g. Chrome 131"
                value={browser}
                onChange={(e) => setBrowser(e.target.value)}
                maxLength={100}
              />
              {errors.browser && <p className="field-error">{errors.browser}</p>}
            </div>

            <div className="form-group">
              <label htmlFor="issue-env-os" className="form-label">
                Operating system
              </label>
              <input
                id="issue-env-os"
                type="text"
                className={`input ${errors.operatingSystem ? 'input-error' : ''}`}
                placeholder="e.g. Windows 11, macOS 15"
                value={operatingSystem}
                onChange={(e) => setOperatingSystem(e.target.value)}
                maxLength={100}
              />
              {errors.operatingSystem && (
                <p className="field-error">{errors.operatingSystem}</p>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="issue-env-device" className="form-label">
                Device
              </label>
              <input
                id="issue-env-device"
                type="text"
                className={`input ${errors.device ? 'input-error' : ''}`}
                placeholder="e.g. Desktop, iPhone 15"
                value={device}
                onChange={(e) => setDevice(e.target.value)}
                maxLength={100}
              />
              {errors.device && <p className="field-error">{errors.device}</p>}
            </div>

            <div className="form-group">
              <label htmlFor="issue-env-version" className="form-label">
                App version
              </label>
              <input
                id="issue-env-version"
                type="text"
                className={`input ${errors.appVersion ? 'input-error' : ''}`}
                placeholder="e.g. v2.4.1"
                value={appVersion}
                onChange={(e) => setAppVersion(e.target.value)}
                maxLength={50}
              />
              {errors.appVersion && <p className="field-error">{errors.appVersion}</p>}
            </div>
          </div>
        </section>

        <TriagePanel
          title={title}
          description={description}
          project={project}
          excludeIssueId={initialIssue?._id || null}
          currentPriority={priority}
          onApplyPriority={(suggested) => setPriority(suggested)}
        />

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting
              ? isEditing
                ? 'Saving...'
                : 'Creating...'
              : isEditing
                ? 'Save Changes'
                : 'Create Issue'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
