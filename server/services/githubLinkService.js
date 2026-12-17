const DEVELOPMENT_LINK_TYPES = ['pull_request', 'commit'];
const DEVELOPMENT_LINK_STATUSES = ['open', 'merged', 'closed', 'unknown'];
const DEVELOPMENT_LINK_FIELDS = ['type', 'url', 'title', 'reference', 'status'];
const MAX_DEVELOPMENT_LINKS = 20;

const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const REPO_SEGMENT_PATTERN = /^[A-Za-z0-9_.-]+$/;
const PR_ID_PATTERN = /^\d+$/;
const COMMIT_SHA_PATTERN = /^[0-9a-fA-F]{7,40}$/;

/**
 * Strictly validate and canonicalize a manually supplied GitHub PR or Commit HTTPS URL.
 * Rejects credentials, non-GitHub hosts, http/javascript/custom schemes, and invalid paths.
 */
const validateAndNormalizeGithubUrl = (rawUrl, type) => {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'GitHub URL must be a string' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'GitHub URL is required' };
  }
  if (trimmed.length > 500) {
    return { valid: false, error: 'GitHub URL cannot exceed 500 characters' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'GitHub URL must be a valid URL' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'GitHub URL must use HTTPS (https://github.com/...)' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'GitHub URL must not contain embedded credentials' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!GITHUB_HOSTS.has(host)) {
    return { valid: false, error: 'Only github.com URLs are permitted' };
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length !== 4) {
    return {
      valid: false,
      error:
        type === 'commit'
          ? 'Commit URL must match https://github.com/<owner>/<repo>/commit/<sha>'
          : 'Pull request URL must match https://github.com/<owner>/<repo>/pull/<number>',
    };
  }

  const [owner, repo, kind, identifier] = segments;
  if (
    !REPO_SEGMENT_PATTERN.test(owner) ||
    !REPO_SEGMENT_PATTERN.test(repo) ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..'
  ) {
    return { valid: false, error: 'GitHub repository owner/name in URL is invalid' };
  }

  if (type === 'pull_request') {
    if (kind !== 'pull' || !PR_ID_PATTERN.test(identifier)) {
      return {
        valid: false,
        error: 'Pull request URL must match https://github.com/<owner>/<repo>/pull/<number>',
      };
    }
    return {
      valid: true,
      normalizedUrl: `https://github.com/${owner}/${repo}/pull/${identifier}`,
      derivedReference: `#${identifier}`,
    };
  }

  if (type === 'commit') {
    if (kind !== 'commit' || !COMMIT_SHA_PATTERN.test(identifier)) {
      return {
        valid: false,
        error: 'Commit URL must match https://github.com/<owner>/<repo>/commit/<7-40 hex SHA>',
      };
    }
    const lowerSha = identifier.toLowerCase();
    return {
      valid: true,
      normalizedUrl: `https://github.com/${owner}/${repo}/commit/${lowerSha}`,
      derivedReference: lowerSha.slice(0, 7),
    };
  }

  return {
    valid: false,
    error: `Link type must be one of: ${DEVELOPMENT_LINK_TYPES.join(', ')}`,
  };
};

const sanitizeDevelopmentLink = (input, existing = null) => {
  const type = input.type !== undefined ? input.type : existing?.type;
  const rawUrl = input.url !== undefined ? input.url : existing?.url;
  const { normalizedUrl, derivedReference } = validateAndNormalizeGithubUrl(rawUrl, type);

  const title =
    input.title !== undefined
      ? typeof input.title === 'string'
        ? input.title.trim()
        : ''
      : existing?.title || '';

  const explicitRef =
    input.reference !== undefined
      ? typeof input.reference === 'string'
        ? input.reference.trim()
        : ''
      : existing?.reference || '';

  const status =
    input.status !== undefined ? input.status : existing?.status || 'unknown';

  return {
    type,
    url: normalizedUrl,
    title,
    reference: explicitRef || derivedReference || '',
    status,
  };
};

module.exports = {
  DEVELOPMENT_LINK_TYPES,
  DEVELOPMENT_LINK_STATUSES,
  DEVELOPMENT_LINK_FIELDS,
  MAX_DEVELOPMENT_LINKS,
  validateAndNormalizeGithubUrl,
  sanitizeDevelopmentLink,
};
