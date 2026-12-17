const Issue = require('../models/Issue');

const SIMILARITY_THRESHOLD = 0.2;
const rawDupThreshold = Number(process.env.DUPLICATE_SIMILARITY_THRESHOLD);
const DUPLICATE_SIMILARITY_THRESHOLD =
  Number.isFinite(rawDupThreshold) && rawDupThreshold > 0 && rawDupThreshold <= 1
    ? rawDupThreshold
    : SIMILARITY_THRESHOLD;
const MAX_CANDIDATES = 200;
const MAX_SIMILAR_RESULTS = 5;
const MAX_DUPLICATE_LIMIT = 10;

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
  'may', 'might', 'can', 'this', 'that', 'these', 'those', 'it', 'its', 'into',
  'onto', 'up', 'out', 'if', 'then', 'than', 'so', 'very', 'just', 'also',
  'when', 'while', 'where', 'which', 'who', 'whom', 'what', 'how', 'all', 'any',
  'there', 'here', 'their', 'our', 'your', 'they', 'we', 'you', 'he', 'she',
]);

/**
 * Weighted triage dimensions. Each dimension has a bounded contribution
 * so no single stray keyword forces a critical classification alone.
 */
const TRIAGE_DIMENSIONS = [
  {
    id: 'availability',
    label: 'Service availability',
    missingHint: 'Service availability impact (whether any service or endpoint is down or unreachable)',
    highImpact: true,
    rules: [
      {
        weight: 30,
        pattern: /\b(outage|downtime|service down|production down|system down|502|503|504|unreachable|unresponsive|server crash|app crash)\b/i,
        reason: 'Service availability: critical outage or unreachable service indicators',
      },
      {
        weight: 18,
        pattern: /\b(timeout|timed out|crash|crashes|crashing|freeze|freezing|hangs|hanging)\b/i,
        reason: 'Service availability: stability or timeout degradation detected',
      },
    ],
  },
  {
    id: 'security',
    label: 'Security indicators',
    missingHint: 'Security implications (whether authentication, authorization, or sensitive data is exposed)',
    highImpact: true,
    rules: [
      {
        weight: 32,
        pattern: /\b(vulnerability|xss|csrf|sql injection|auth bypass|authentication bypass|privilege escalation|data leak|secret leak|exposed credentials|token leak|unauthorized access)\b/i,
        reason: 'Security risk: potential vulnerability, auth bypass, or data exposure indicator',
      },
      {
        weight: 18,
        pattern: /\b(security|permission|forbidden|401|403|hijack|spoof|breach|encryption)\b/i,
        reason: 'Security risk: access control or security-sensitive area involved',
      },
    ],
  },
  {
    id: 'severity',
    label: 'Error severity',
    missingHint: 'Error severity (error codes, data corruption risk, or crash details)',
    highImpact: true,
    rules: [
      {
        weight: 26,
        pattern: /\b(data loss|data corruption|corrupts|corrupted|fatal|panic|deadlock|memory leak|500 internal|unhandled exception|infinite loop)\b/i,
        reason: 'Error severity: severe failure, crash, or data integrity risk',
      },
      {
        weight: 14,
        pattern: /\b(regression|exception|stack trace|500 error|fails|failing|broken|incorrect calculation)\b/i,
        reason: 'Error severity: functional failure or regression reported',
      },
      {
        weight: -12,
        pattern: /\b(typo|spelling|cosmetic|alignment|padding|margin|whitespace|readme|documentation|docs|nitpick|cleanup)\b/i,
        reason: 'Error severity: low-risk cosmetic or documentation issue',
      },
    ],
  },
  {
    id: 'business',
    label: 'Business functionality affected',
    missingHint: 'Business functionality affected (which core workflow or feature is impacted)',
    highImpact: true,
    rules: [
      {
        weight: 20,
        pattern: /\b(payment|checkout|billing|invoice|login|sign in|signup|authentication|database write|data sync|deployment|ci\/cd|api gateway)\b/i,
        reason: 'Business impact: core authentication, billing, or primary data pipeline affected',
      },
      {
        weight: 10,
        pattern: /\b(dashboard|search|filter|export|import|notification|webhook|upload|download)\b/i,
        reason: 'Business impact: secondary product workflow affected',
      },
    ],
  },
  {
    id: 'user_impact',
    label: 'User impact',
    missingHint: 'User impact (whether users are blocked or experiencing degraded behavior)',
    highImpact: true,
    rules: [
      {
        weight: 18,
        pattern: /\b(cannot|can't|unable to|blocked|prevents users|stops working|completely broken|fails to load)\b/i,
        reason: 'User impact: users are blocked from completing an action',
      },
      {
        weight: 10,
        pattern: /\b(slow|latency|lag|delay|confusing|inconsistent|intermittent)\b/i,
        reason: 'User impact: degraded user experience or intermittent behavior',
      },
    ],
  },
  {
    id: 'scope',
    label: 'Scope of impact',
    missingHint: 'Scope of impact (how many users, projects, or environments are affected)',
    highImpact: false,
    rules: [
      {
        weight: 15,
        pattern: /\b(all users|everyone|entire system|every project|production|all customers|global|widespread|100%)\b/i,
        reason: 'Scope of impact: affects all users or production environment',
      },
      {
        weight: -10,
        pattern: /\b(edge case|single user|rare|specific browser|internal tool|dev only|staging only|local only)\b/i,
        reason: 'Scope of impact: isolated to a narrow edge case or non-production environment',
      },
    ],
  },
  {
    id: 'workaround',
    label: 'Workaround availability',
    missingHint: 'Workaround availability (whether a temporary workaround exists)',
    highImpact: false,
    rules: [
      {
        weight: 12,
        pattern: /\b(no workaround|without workaround|no fallback|no alternative)\b/i,
        reason: 'Workaround: no temporary workaround is available',
      },
      {
        weight: -14,
        pattern: /\b(workaround exists|has workaround|temporary workaround|can refresh|refreshing fixes|minor inconvenience)\b/i,
        reason: 'Workaround: a temporary workaround is available',
      },
    ],
  },
];

const normalizeAndTokenize = (text) => {
  if (!text || typeof text !== 'string') return [];
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  return cleaned;
};

const computeJaccardSimilarity = (tokensA, tokensB) => {
  if (tokensA.length === 0 || tokensB.length === 0) return { score: 0, matchedTerms: [] };

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  const matchedTerms = [];

  for (const token of setA) {
    if (setB.has(token)) {
      matchedTerms.push(token);
    }
  }

  const unionSize = setA.size + setB.size - matchedTerms.length;
  const score = unionSize > 0 ? matchedTerms.length / unionSize : 0;

  return {
    score: Number(score.toFixed(2)),
    matchedTerms: matchedTerms.slice(0, 6),
  };
};

/**
 * Deterministic, explainable priority recommender using multi-signal weighted rules.
 */
const scoreIssuePriority = ({ title = '', description = '' }) => {
  const combined = `${title}\n${description}`.trim();
  const baseScore = 25;
  let score = baseScore;

  const reasons = [];
  const missingFactors = [];
  const matchedDimensions = [];
  let positiveHighImpactCount = 0;

  for (const dimension of TRIAGE_DIMENSIONS) {
    let dimensionMatched = false;
    let bestRule = null;

    for (const rule of dimension.rules) {
      if (rule.pattern.test(combined)) {
        dimensionMatched = true;
        if (!bestRule || Math.abs(rule.weight) > Math.abs(bestRule.weight)) {
          bestRule = rule;
        }
      }
    }

    if (dimensionMatched && bestRule) {
      score += bestRule.weight;
      reasons.push(bestRule.reason);
      matchedDimensions.push(dimension.id);
      if (dimension.highImpact && bestRule.weight > 0) {
        positiveHighImpactCount += 1;
      }
    } else {
      missingFactors.push(dimension.missingHint);
    }
  }

  score = Math.max(0, Math.min(100, score));

  let priority = 'medium';
  let cappedFromCritical = false;

  if (score >= 70) {
    if (positiveHighImpactCount >= 2) {
      priority = 'critical';
    } else {
      priority = 'high';
      cappedFromCritical = true;
    }
  } else if (score >= 50) {
    priority = 'high';
  } else if (score >= 25) {
    priority = 'medium';
  } else {
    priority = 'low';
  }

  if (cappedFromCritical) {
    reasons.push(
      'Held at "high" instead of "critical" because only one high-severity dimension was established'
    );
  }

  if (reasons.length === 0) {
    reasons.push(
      'No strong severity or impact indicators found; defaulted to baseline "medium" priority'
    );
  }

  // Genuine confidence derived from dimension coverage, margin from threshold, and description detail
  const coverageRatio = matchedDimensions.length / TRIAGE_DIMENSIONS.length;
  const boundaries = [25, 50, 70];
  const minDistance = Math.min(...boundaries.map((b) => Math.abs(score - b)));
  const marginBonus = Math.min(0.25, (minDistance / 25) * 0.25);
  const detailBonus =
    description.trim().length >= 60
      ? 0.15
      : description.trim().length >= 20
        ? 0.08
        : 0;

  let confidence = 0.32 + coverageRatio * 0.45 + marginBonus + detailBonus;
  if (matchedDimensions.length === 0) {
    confidence = Math.min(confidence, 0.42);
  }
  confidence = Number(Math.max(0.3, Math.min(0.95, confidence)).toFixed(2));

  return {
    priority,
    confidence,
    score,
    reasons,
    missingFactors,
  };
};

const buildDescriptionPreview = (text, maxLength = 140) => {
  if (!text || typeof text !== 'string') return '';
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 3).trimEnd()}...`;
};

const evaluateCandidateMatches = async ({
  title = '',
  description = '',
  project = null,
  excludeIssueId = null,
  threshold = SIMILARITY_THRESHOLD,
  maxResults = MAX_SIMILAR_RESULTS,
}) => {
  const inputAllTokens = normalizeAndTokenize(`${title} ${description}`);
  const inputTitleTokens = normalizeAndTokenize(title);
  if (inputAllTokens.length === 0 && inputTitleTokens.length === 0) {
    return { evaluatedCount: 0, matches: [] };
  }

  const filter = {};
  if (project) {
    filter.project = project;
  }
  if (excludeIssueId) {
    filter._id = { $ne: excludeIssueId };
  }

  const candidates = await Issue.find(filter)
    .select('_id issueKey title description status priority project createdAt')
    .sort({ createdAt: -1 })
    .limit(MAX_CANDIDATES)
    .lean();

  const matches = [];
  for (const candidate of candidates) {
    const candAllTokens = normalizeAndTokenize(
      `${candidate.title || ''} ${candidate.description || ''}`
    );
    const candTitleTokens = normalizeAndTokenize(candidate.title || '');

    const combined = computeJaccardSimilarity(inputAllTokens, candAllTokens);
    const titleOnly = computeJaccardSimilarity(inputTitleTokens, candTitleTokens);
    const bestScore = Math.max(combined.score, titleOnly.score);

    if (bestScore >= threshold) {
      const mergedTerms = [...new Set([...titleOnly.matchedTerms, ...combined.matchedTerms])].slice(
        0,
        6
      );
      matches.push({
        _id: candidate._id,
        issueKey: candidate.issueKey || null,
        title: candidate.title,
        descriptionPreview: buildDescriptionPreview(candidate.description),
        status: candidate.status,
        priority: candidate.priority,
        similarity: bestScore,
        matchedTerms: mergedTerms,
      });
    }
  }

  matches.sort((a, b) => b.similarity - a.similarity);
  return {
    evaluatedCount: candidates.length,
    matches: matches.slice(0, maxResults),
  };
};

/**
 * Find similar existing issues using normalized token Jaccard similarity.
 * Scoped to the latest 200 issues (filtered by project when provided), excluding edited issue.
 */
const findSimilarIssues = async ({
  title = '',
  description = '',
  project = null,
  excludeIssueId = null,
}) => {
  const { matches } = await evaluateCandidateMatches({
    title,
    description,
    project,
    excludeIssueId,
    threshold: DUPLICATE_SIMILARITY_THRESHOLD,
    maxResults: MAX_SIMILAR_RESULTS,
  });
  return matches;
};

/**
 * Additive rule-based duplicate suggestion check reusing Jaccard similarity.
 * Never rejects creation or mutates existing issues; returns possible matches only.
 */
const findPossibleDuplicates = async ({
  title = '',
  description = '',
  project = null,
  excludeIssueId = null,
  limit = MAX_SIMILAR_RESULTS,
}) => {
  const trimmedTitle = typeof title === 'string' ? title.trim() : '';
  const trimmedDesc = typeof description === 'string' ? description.trim() : '';
  const effectiveLimit = Math.min(
    MAX_DUPLICATE_LIMIT,
    Math.max(1, Number(limit) || MAX_SIMILAR_RESULTS)
  );

  if (trimmedTitle.length < 2 && trimmedDesc.length < 2) {
    return {
      method: 'rule-based-jaccard',
      threshold: DUPLICATE_SIMILARITY_THRESHOLD,
      limit: effectiveLimit,
      evaluatedCount: 0,
      possibleMatches: [],
    };
  }

  const { evaluatedCount, matches } = await evaluateCandidateMatches({
    title: trimmedTitle,
    description: trimmedDesc,
    project,
    excludeIssueId,
    threshold: DUPLICATE_SIMILARITY_THRESHOLD,
    maxResults: effectiveLimit,
  });

  return {
    method: 'rule-based-jaccard',
    threshold: DUPLICATE_SIMILARITY_THRESHOLD,
    limit: effectiveLimit,
    evaluatedCount,
    possibleMatches: matches,
  };
};

const analyzeIssueTriage = async ({
  title,
  description = '',
  project = null,
  excludeIssueId = null,
}) => {
  const recommendation = scoreIssuePriority({ title, description });
  const similarIssues = await findSimilarIssues({
    title,
    description,
    project,
    excludeIssueId,
  });

  return {
    recommendation,
    similarIssues,
  };
};

module.exports = {
  SIMILARITY_THRESHOLD,
  DUPLICATE_SIMILARITY_THRESHOLD,
  MAX_CANDIDATES,
  MAX_DUPLICATE_LIMIT,
  normalizeAndTokenize,
  computeJaccardSimilarity,
  scoreIssuePriority,
  findSimilarIssues,
  findPossibleDuplicates,
  analyzeIssueTriage,
};
