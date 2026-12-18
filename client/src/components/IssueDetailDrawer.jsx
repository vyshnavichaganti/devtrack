import { useCallback, useEffect, useState } from 'react';
import {
  addIssueComment,
  deleteIssueComment,
  getIssueActivity,
} from '../api/activityApi';
import {
  addDevelopmentLink,
  deleteDevelopmentLink,
  updateDevelopmentLink,
} from '../api/issueApi';
import { ISSUE_STATUSES } from '../constants/issueOptions';
import { formatDateTime } from '../utils/dateFormat';
import { PriorityBadge, StatusBadge } from './StatusBadge';
import { SlaBadge } from './SlaBadge';

const ACTIVITY_LABELS = {
  created: 'Created',
  comment: 'Comment',
  status_change: 'Status',
  priority_change: 'Priority',
  assignee_change: 'Assignee',
  sprint_change: 'Sprint',
  field_update: 'Updated',
};

const LINK_TYPE_OPTIONS = [
  { value: 'pull_request', label: 'Pull Request' },
  { value: 'commit', label: 'Commit' },
];

const LINK_STATUS_OPTIONS = [
  { value: 'unknown', label: 'Unspecified' },
  { value: 'open', label: 'Open' },
  { value: 'merged', label: 'Merged' },
  { value: 'closed', label: 'Closed' },
];

function validateClientGithubUrl(rawUrl, type) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return 'GitHub URL is required.';
  if (trimmed.length > 500) return 'GitHub URL cannot exceed 500 characters.';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Please enter a valid GitHub HTTPS URL.';
  }
  if (parsed.protocol !== 'https:') {
    return 'Only https:// GitHub URLs are allowed.';
  }
  if (parsed.username || parsed.password) {
    return 'URL must not contain credentials.';
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    return 'Only github.com URLs are supported.';
  }
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length !== 4) {
    return type === 'commit'
      ? 'Use format https://github.com/<owner>/<repo>/commit/<sha>.'
      : 'Use format https://github.com/<owner>/<repo>/pull/<number>.';
  }
  if (type === 'pull_request' && (parts[2] !== 'pull' || !/^\d+$/.test(parts[3]))) {
    return 'Pull request URL must end with /pull/<number>.';
  }
  if (type === 'commit' && (parts[2] !== 'commit' || !/^[0-9a-fA-F]{7,40}$/.test(parts[3]))) {
    return 'Commit URL must end with /commit/<7-40 hex SHA>.';
  }
  return '';
}

function isSafeGithubHref(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'github.com' || host === 'www.github.com') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function LinkIcon({ type }) {
  if (type === 'commit') {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="2.75" />
        <line x1="1" y1="8" x2="5.25" y2="8" />
        <line x1="10.75" y1="8" x2="15" y2="8" />
      </svg>
    );
  }
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <circle cx="4" cy="3.5" r="1.5" />
      <circle cx="4" cy="12.5" r="1.5" />
      <circle cx="12" cy="12.5" r="1.5" />
      <line x1="4" y1="5" x2="4" y2="11" />
      <path d="M12 11V6a2 2 0 0 0-2-2H8" />
    </svg>
  );
}

export function IssueDetailDrawer({
  issue,
  refreshToken,
  updatingIssueId,
  elevated = false,
  disableEscape = false,
  onClose,
  onStatusChange,
  onEditIssue,
  onDeleteIssue,
  onIssueUpdated,
  onNotify,
}) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [viewFilter, setViewFilter] = useState('all');

  const [author, setAuthor] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState(null);

  const [linkFormOpen, setLinkFormOpen] = useState(false);
  const [editingLinkId, setEditingLinkId] = useState(null);
  const [linkType, setLinkType] = useState('pull_request');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkReference, setLinkReference] = useState('');
  const [linkStatus, setLinkStatus] = useState('open');
  const [linkError, setLinkError] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [confirmRemoveLinkId, setConfirmRemoveLinkId] = useState(null);
  const [removingLinkId, setRemovingLinkId] = useState(null);

  const issueId = issue?._id;

  const fetchActivity = useCallback(async () => {
    if (!issueId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getIssueActivity(issueId);
      setActivities(res.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    if (!issueId) return undefined;
    let cancelled = false;

    getIssueActivity(issueId)
      .then((res) => {
        if (!cancelled) {
          setActivities(res.data || []);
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
  }, [issueId, refreshToken]);

  useEffect(() => {
    if (!issue || disableEscape) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [issue, disableEscape, onClose]);

  if (!issue) return null;

  const env = issue.environment || {};
  const hasEnvironmentDetails = Boolean(
    env.browser || env.operatingSystem || env.device || env.appVersion
  );
  const hasBugReportDetails = Boolean(
    issue.stepsToReproduce ||
      issue.expectedBehavior ||
      issue.actualBehavior ||
      hasEnvironmentDetails
  );

  const comments = activities.filter((item) => item.type === 'comment');
  const systemEvents = activities.filter((item) => item.type !== 'comment');
  const visibleActivities =
    viewFilter === 'comments'
      ? comments
      : viewFilter === 'changes'
        ? systemEvents
        : activities;

  const handleCommentSubmit = async (event) => {
    event.preventDefault();
    if (postingComment) return;

    const trimmed = commentText.trim();
    if (!trimmed) {
      setCommentError('Comment message cannot be empty.');
      return;
    }
    if (trimmed.length > 2000) {
      setCommentError('Comment message cannot exceed 2000 characters.');
      return;
    }
    if (author.trim().length > 100) {
      setCommentError('Author name cannot exceed 100 characters.');
      return;
    }

    setCommentError('');
    setPostingComment(true);
    try {
      const res = await addIssueComment(issue._id, {
        message: trimmed,
        author: author.trim(),
      });
      setActivities((prev) => [...prev, res.data]);
      setCommentText('');
      onNotify?.('success', 'Comment posted.');
    } catch (err) {
      setCommentError(err.message);
      onNotify?.('error', err.message);
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (deletingCommentId) return;
    setDeletingCommentId(commentId);
    try {
      await deleteIssueComment(issue._id, commentId);
      setActivities((prev) => prev.filter((item) => item._id !== commentId));
      onNotify?.('success', 'Comment deleted.');
    } catch (err) {
      onNotify?.('error', err.message);
    } finally {
      setDeletingCommentId(null);
    }
  };

  const resetLinkForm = () => {
    setLinkFormOpen(false);
    setEditingLinkId(null);
    setLinkType('pull_request');
    setLinkUrl('');
    setLinkTitle('');
    setLinkReference('');
    setLinkStatus('open');
    setLinkError('');
  };

  const openAddLinkForm = () => {
    setEditingLinkId(null);
    setLinkType('pull_request');
    setLinkUrl('');
    setLinkTitle('');
    setLinkReference('');
    setLinkStatus('open');
    setLinkError('');
    setConfirmRemoveLinkId(null);
    setLinkFormOpen(true);
  };

  const openEditLinkForm = (link) => {
    setEditingLinkId(link._id);
    setLinkType(link.type || 'pull_request');
    setLinkUrl(link.url || '');
    setLinkTitle(link.title || '');
    setLinkReference(link.reference || '');
    setLinkStatus(link.status || 'unknown');
    setLinkError('');
    setConfirmRemoveLinkId(null);
    setLinkFormOpen(true);
  };

  const handleLinkSubmit = async (event) => {
    event.preventDefault();
    if (savingLink) return;

    const urlMsg = validateClientGithubUrl(linkUrl, linkType);
    if (urlMsg) {
      setLinkError(urlMsg);
      return;
    }
    if (linkTitle.trim().length > 200) {
      setLinkError('Link title cannot exceed 200 characters.');
      return;
    }
    if (linkReference.trim().length > 64) {
      setLinkError('Reference cannot exceed 64 characters.');
      return;
    }

    setLinkError('');
    setSavingLink(true);
    const payload = {
      type: linkType,
      url: linkUrl.trim(),
      title: linkTitle.trim(),
      reference: linkReference.trim(),
      status: linkStatus,
    };

    try {
      const res = editingLinkId
        ? await updateDevelopmentLink(issue._id, editingLinkId, payload)
        : await addDevelopmentLink(issue._id, payload);
      if (res.issue) {
        await onIssueUpdated?.(res.issue);
      }
      resetLinkForm();
      onNotify?.(
        'success',
        editingLinkId ? 'Development link updated.' : 'Development link added.'
      );
    } catch (err) {
      setLinkError(err.message);
      onNotify?.('error', err.message);
    } finally {
      setSavingLink(false);
    }
  };

  const handleConfirmRemoveLink = async (linkId) => {
    if (removingLinkId) return;
    setRemovingLinkId(linkId);
    try {
      const res = await deleteDevelopmentLink(issue._id, linkId);
      if (res.issue) {
        await onIssueUpdated?.(res.issue);
      }
      setConfirmRemoveLinkId(null);
      if (editingLinkId === linkId) {
        resetLinkForm();
      }
      onNotify?.('success', 'Development link removed.');
    } catch (err) {
      onNotify?.('error', err.message);
    } finally {
      setRemovingLinkId(null);
    }
  };

  const developmentLinks = Array.isArray(issue.developmentLinks)
    ? issue.developmentLinks
    : [];

  return (
    <div
      className={elevated ? 'drawer-backdrop drawer-backdrop-elevated' : 'drawer-backdrop'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-issue-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className="drawer-panel">
        <header className="drawer-header">
          <div className="drawer-badges">
            {issue.issueKey && (
              <span className="issue-key-chip">{issue.issueKey}</span>
            )}
            <span className="project-chip">{issue.project?.name || 'Unknown'}</span>
            <StatusBadge status={issue.status} />
            <PriorityBadge priority={issue.priority} />
            <SlaBadge sla={issue.sla} showCountdown />
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close issue details"
          >
            ✕
          </button>
        </header>

        <div className="drawer-body">
          <h2 id="drawer-issue-title" className="drawer-title">
            {issue.title}
          </h2>

          <p className="drawer-description">
            {issue.description || 'No description provided for this issue.'}
          </p>

          <div className="drawer-meta-grid">
            <div className="meta-box">
              <span className="meta-label">Status</span>
              <select
                aria-label="Drawer issue status"
                className="select select-sm"
                value={issue.status}
                disabled={updatingIssueId === issue._id}
                onChange={(e) => onStatusChange(issue._id, e.target.value)}
              >
                {ISSUE_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="meta-box">
              <span className="meta-label">Assignee</span>
              <span className="meta-value">{issue.assignee || 'Unassigned'}</span>
            </div>

            <div className="meta-box">
              <span className="meta-label">Sprint / Points</span>
              <span className="meta-value">
                {issue.sprint?.name || 'Backlog'}
                {issue.storyPoints ? ` · ${issue.storyPoints} pts` : ''}
              </span>
            </div>

            <div className="meta-box">
              <span className="meta-label">Created</span>
              <span className="meta-value">{formatDateTime(issue.createdAt)}</span>
            </div>

            <div className="meta-box">
              <span className="meta-label">Updated</span>
              <span className="meta-value">{formatDateTime(issue.updatedAt)}</span>
            </div>

            {issue.resolvedAt && (
              <div className="meta-box meta-box-resolved">
                <span className="meta-label">Resolved</span>
                <span className="meta-value">{formatDateTime(issue.resolvedAt)}</span>
              </div>
            )}

            {issue.sla && (
              <div className={`meta-box meta-box-sla-${issue.sla.status}`}>
                <span className="meta-label">
                  {issue.sla.isCustomDueDate ? 'Custom SLA Due' : `Policy SLA (${issue.sla.targetHours}h)`}
                </span>
                <span className="meta-value">{formatDateTime(issue.sla.dueAt)}</span>
              </div>
            )}
          </div>

          <section className="drawer-section" aria-label="Bug Report Details">
            <div className="drawer-section-header">
              <h3>Bug Report Details</h3>
            </div>

            {!hasBugReportDetails ? (
              <div className="drawer-state drawer-empty-inline">
                No bug-report details supplied for this issue.
              </div>
            ) : (
              <div className="bug-detail-stack">
                {issue.stepsToReproduce && (
                  <div className="bug-detail-block">
                    <span className="bug-detail-label">Steps to Reproduce</span>
                    <p className="bug-detail-text">{issue.stepsToReproduce}</p>
                  </div>
                )}

                {issue.expectedBehavior && (
                  <div className="bug-detail-block">
                    <span className="bug-detail-label">Expected Behaviour</span>
                    <p className="bug-detail-text">{issue.expectedBehavior}</p>
                  </div>
                )}

                {issue.actualBehavior && (
                  <div className="bug-detail-block">
                    <span className="bug-detail-label">Actual Behaviour</span>
                    <p className="bug-detail-text">{issue.actualBehavior}</p>
                  </div>
                )}

                {hasEnvironmentDetails && (
                  <div className="drawer-meta-grid">
                    {env.browser && (
                      <div className="meta-box">
                        <span className="meta-label">Browser</span>
                        <span className="meta-value">{env.browser}</span>
                      </div>
                    )}
                    {env.operatingSystem && (
                      <div className="meta-box">
                        <span className="meta-label">Operating System</span>
                        <span className="meta-value">{env.operatingSystem}</span>
                      </div>
                    )}
                    {env.device && (
                      <div className="meta-box">
                        <span className="meta-label">Device</span>
                        <span className="meta-value">{env.device}</span>
                      </div>
                    )}
                    {env.appVersion && (
                      <div className="meta-box">
                        <span className="meta-label">App Version</span>
                        <span className="meta-value">{env.appVersion}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="drawer-section" aria-label="Development Links">
            <div className="drawer-section-header">
              <h3>Development Links ({developmentLinks.length})</h3>
              {!linkFormOpen && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={openAddLinkForm}
                  disabled={developmentLinks.length >= 20}
                  title={
                    developmentLinks.length >= 20
                      ? 'Maximum 20 links per issue reached'
                      : 'Link a GitHub PR or commit'
                  }
                >
                  + Add Link
                </button>
              )}
            </div>

            {linkFormOpen && (
              <form
                onSubmit={handleLinkSubmit}
                noValidate
                className="dev-link-form"
                aria-label={editingLinkId ? 'Edit development link' : 'Add development link'}
              >
                <div className="form-grid-2">
                  <div className="form-group">
                    <label htmlFor="dev-link-type" className="form-label">
                      Link Type
                    </label>
                    <select
                      id="dev-link-type"
                      className="select select-sm"
                      value={linkType}
                      onChange={(e) => {
                        setLinkType(e.target.value);
                        if (e.target.value === 'commit' && linkStatus === 'open') {
                          setLinkStatus('unknown');
                        }
                      }}
                    >
                      {LINK_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="dev-link-status" className="form-label">
                      Status (Optional)
                    </label>
                    <select
                      id="dev-link-status"
                      className="select select-sm"
                      value={linkStatus}
                      onChange={(e) => setLinkStatus(e.target.value)}
                    >
                      {LINK_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="dev-link-url" className="form-label">
                    GitHub URL <span className="required-mark">*</span>
                  </label>
                  <input
                    id="dev-link-url"
                    type="url"
                    className={`input ${linkError ? 'input-error' : ''}`}
                    placeholder={
                      linkType === 'commit'
                        ? 'https://github.com/org/repo/commit/abc1234'
                        : 'https://github.com/org/repo/pull/42'
                    }
                    value={linkUrl}
                    onChange={(e) => {
                      setLinkUrl(e.target.value);
                      if (linkError) setLinkError('');
                    }}
                    maxLength={500}
                  />
                </div>

                <div className="form-grid-2">
                  <div className="form-group">
                    <label htmlFor="dev-link-title" className="form-label">
                      Title (Optional)
                    </label>
                    <input
                      id="dev-link-title"
                      type="text"
                      className="input"
                      placeholder="e.g. Fix session token expiry"
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      maxLength={200}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="dev-link-ref" className="form-label">
                      PR # / Commit Hash (Optional)
                    </label>
                    <input
                      id="dev-link-ref"
                      type="text"
                      className="input"
                      placeholder={linkType === 'commit' ? 'Auto from SHA' : 'Auto e.g. #42'}
                      value={linkReference}
                      onChange={(e) => setLinkReference(e.target.value)}
                      maxLength={64}
                    />
                  </div>
                </div>

                {linkError && <p className="field-error">{linkError}</p>}

                <div className="dev-link-form-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={resetLinkForm}
                    disabled={savingLink}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={savingLink}
                  >
                    {savingLink
                      ? 'Saving...'
                      : editingLinkId
                        ? 'Save Link'
                        : 'Attach Link'}
                  </button>
                </div>
              </form>
            )}

            {developmentLinks.length === 0 ? (
              <div className="drawer-state drawer-empty-inline">
                No GitHub pull requests or commits linked yet.
              </div>
            ) : (
              <ul className="dev-link-list">
                {developmentLinks.map((link) => {
                  const safeUrl = isSafeGithubHref(link.url) ? link.url : null;
                  const fallbackTitle =
                    link.type === 'commit' ? 'GitHub Commit' : 'GitHub Pull Request';
                  const confirming = confirmRemoveLinkId === link._id;

                  return (
                    <li key={link._id} className="dev-link-item">
                      <div className="dev-link-top">
                        <div className="dev-link-heading">
                          <span className="dev-link-icon">
                            <LinkIcon type={link.type} />
                          </span>
                          <span className="dev-link-title">
                            {link.title || fallbackTitle}
                          </span>
                          {link.reference && (
                            <span className="dev-link-ref">{link.reference}</span>
                          )}
                          {link.status && link.status !== 'unknown' && (
                            <span
                              className={`dev-link-status dev-link-status-${link.status}`}
                            >
                              {link.status}
                            </span>
                          )}
                        </div>

                        <div className="dev-link-actions">
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary btn-sm"
                              aria-label={`Open GitHub link ${link.reference || link.title || ''}`}
                            >
                              Open on GitHub
                            </a>
                          )}
                          <button
                            type="button"
                            className="btn-link"
                            onClick={() => openEditLinkForm(link)}
                            aria-label={`Edit link ${link.reference || link.title || link.url}`}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-link btn-link-danger"
                            onClick={() => setConfirmRemoveLinkId(link._id)}
                            aria-label={`Remove link ${link.reference || link.title || link.url}`}
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      <div className="dev-link-url">{link.url}</div>

                      {confirming && (
                        <div className="dev-link-confirm">
                          <span>Remove this GitHub link?</span>
                          <div className="dev-link-confirm-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setConfirmRemoveLinkId(null)}
                              disabled={removingLinkId === link._id}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={removingLinkId === link._id}
                              onClick={() => handleConfirmRemoveLink(link._id)}
                            >
                              {removingLinkId === link._id
                                ? 'Removing...'
                                : 'Confirm Remove'}
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="drawer-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onEditIssue(issue)}
            >
              Edit Issue
            </button>
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => onDeleteIssue(issue)}
            >
              Delete Issue
            </button>
          </div>

          <section className="drawer-section" aria-label="Activity timeline and comments">
            <div className="drawer-section-header">
              <h3>
                Activity Timeline &amp; Comments ({activities.length})
              </h3>
              <div className="segmented-tabs" role="tablist" aria-label="Activity filter">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewFilter === 'all'}
                  className={`seg-btn ${viewFilter === 'all' ? 'seg-btn-active' : ''}`}
                  onClick={() => setViewFilter('all')}
                >
                  All ({activities.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewFilter === 'comments'}
                  className={`seg-btn ${viewFilter === 'comments' ? 'seg-btn-active' : ''}`}
                  onClick={() => setViewFilter('comments')}
                >
                  Comments ({comments.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewFilter === 'changes'}
                  className={`seg-btn ${viewFilter === 'changes' ? 'seg-btn-active' : ''}`}
                  onClick={() => setViewFilter('changes')}
                >
                  Changes ({systemEvents.length})
                </button>
              </div>
            </div>

            {loading ? (
              <div className="drawer-state">Loading activity timeline...</div>
            ) : error ? (
              <div className="drawer-state drawer-state-error">
                <p>{error}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={fetchActivity}
                >
                  Retry
                </button>
              </div>
            ) : visibleActivities.length === 0 ? (
              <div className="drawer-state">
                {viewFilter === 'comments'
                  ? 'No comments yet. Start the discussion below.'
                  : 'No activity recorded yet.'}
              </div>
            ) : (
              <ul className="timeline-list">
                {visibleActivities.map((entry) => {
                  const isComment = entry.type === 'comment';
                  return (
                    <li
                      key={entry._id}
                      className={`timeline-item ${isComment ? 'timeline-comment' : ''}`}
                    >
                      <div className="timeline-item-top">
                        <div className="timeline-meta">
                          <span
                            className={`timeline-pill timeline-pill-${entry.type}`}
                          >
                            {ACTIVITY_LABELS[entry.type] || entry.type}
                          </span>
                          <strong className="timeline-author">
                            {entry.author || 'System'}
                          </strong>
                          <span className="timeline-time">
                            {formatDateTime(entry.createdAt)}
                          </span>
                        </div>

                        {isComment && (
                          <button
                            type="button"
                            className="btn-link btn-link-danger"
                            disabled={deletingCommentId === entry._id}
                            onClick={() => handleDeleteComment(entry._id)}
                          >
                            {deletingCommentId === entry._id ? 'Deleting...' : 'Delete'}
                          </button>
                        )}
                      </div>

                      {entry.message && (
                        <p className="timeline-message">{entry.message}</p>
                      )}

                      {!isComment &&
                        Array.isArray(entry.changes) &&
                        entry.changes.length > 0 && (
                          <div className="timeline-changes">
                            {entry.changes.map((chg, idx) => (
                              <span key={`${entry._id}-chg-${idx}`} className="change-chip">
                                {chg.field}:{' '}
                                {chg.from !== null && chg.from !== undefined && chg.from !== ''
                                  ? `${chg.from} → `
                                  : ''}
                                {String(chg.to)}
                              </span>
                            ))}
                          </div>
                        )}
                    </li>
                  );
                })}
              </ul>
            )}

            <form
              onSubmit={handleCommentSubmit}
              noValidate
              className="comment-composer"
            >
              <div className="comment-composer-header">
                <label htmlFor="comment-message" className="form-label">
                  Add a Comment
                </label>
                <span className="char-counter">{commentText.trim().length}/2000</span>
              </div>

              <input
                type="text"
                aria-label="Comment author"
                className="input"
                placeholder="Your name (optional, defaults to Engineering Team)"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={100}
              />

              <textarea
                id="comment-message"
                className={`textarea ${commentError ? 'input-error' : ''}`}
                rows={3}
                placeholder="Share investigation notes, root cause, or next steps..."
                value={commentText}
                onChange={(e) => {
                  setCommentText(e.target.value);
                  if (commentError) setCommentError('');
                }}
                maxLength={2000}
              />

              {commentError && <p className="field-error">{commentError}</p>}

              <div className="comment-composer-actions">
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={postingComment}
                >
                  {postingComment ? 'Posting...' : 'Post Comment'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </aside>
    </div>
  );
}
