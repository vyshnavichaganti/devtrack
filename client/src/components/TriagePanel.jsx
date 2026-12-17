import { useState } from 'react';
import { analyzeIssueTriage } from '../api/triageApi';
import { PriorityBadge, StatusBadge } from './StatusBadge';

export function TriagePanel({
  title,
  description,
  project,
  excludeIssueId,
  currentPriority,
  onApplyPriority,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleAnalyze = async () => {
    if (loading) return;

    const trimmedTitle = (title || '').trim();
    if (trimmedTitle.length < 2) {
      setError('Enter at least 2 characters in the issue title before analyzing.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const res = await analyzeIssueTriage({
        title: trimmedTitle,
        description: (description || '').trim(),
        project: project || null,
        excludeIssueId: excludeIssueId || null,
      });
      setResult(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const rec = result?.recommendation;
  const similar = result?.similarIssues || [];
  const alreadyMatches = rec && currentPriority === rec.priority;

  return (
    <section className="triage-panel" aria-label="Smart Issue Triage">
      <div className="triage-header">
        <div>
          <h3 className="triage-title">Smart Issue Triage</h3>
          <p className="triage-subtitle">
            Rule-based priority analysis and similar-issue detection
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleAnalyze}
          disabled={loading}
        >
          {loading ? 'Analyzing...' : 'Analyze Issue'}
        </button>
      </div>

      {error && <p className="field-error">{error}</p>}

      {result && rec && (
        <div className="triage-results">
          <div className="triage-rec-bar">
            <div className="triage-rec-meta">
              <span className="triage-label">Suggested Priority:</span>
              <PriorityBadge priority={rec.priority} />
              <span className="confidence-pill">
                {Math.round(rec.confidence * 100)}% confidence
              </span>
            </div>

            {alreadyMatches ? (
              <span className="applied-tag">Applied</span>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onApplyPriority(rec.priority)}
              >
                Apply Suggested Priority
              </button>
            )}
          </div>

          <div className="triage-block">
            <div className="triage-block-title">Supporting Reasons</div>
            <ul className="triage-list">
              {rec.reasons.map((reason, idx) => (
                <li key={`reason-${idx}`}>{reason}</li>
              ))}
            </ul>
          </div>

          {Array.isArray(rec.missingFactors) && rec.missingFactors.length > 0 && (
            <div className="triage-block">
              <div className="triage-block-title">
                Not Established From Description
              </div>
              <ul className="triage-list triage-list-muted">
                {rec.missingFactors.map((factor, idx) => (
                  <li key={`missing-${idx}`}>{factor}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="triage-block">
            <div className="triage-block-title">
              Potentially Similar Issues ({similar.length})
            </div>
            {similar.length === 0 ? (
              <p className="empty-inline">
                No similar existing issues found above the similarity threshold.
              </p>
            ) : (
              <ul className="similar-list">
                {similar.map((item) => (
                  <li key={item._id} className="similar-item">
                    <div className="similar-main">
                      <div className="issue-title-row">
                        {item.issueKey && (
                          <span className="issue-key-chip">{item.issueKey}</span>
                        )}
                        <span className="similar-title">{item.title}</span>
                      </div>
                      {Array.isArray(item.matchedTerms) &&
                        item.matchedTerms.length > 0 && (
                          <span className="similar-terms">
                            Matched: {item.matchedTerms.join(', ')}
                          </span>
                        )}
                    </div>
                    <div className="similar-badges">
                      <span className="similarity-pill">
                        {Math.round(item.similarity * 100)}% match
                      </span>
                      <StatusBadge status={item.status} />
                      <PriorityBadge priority={item.priority} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
