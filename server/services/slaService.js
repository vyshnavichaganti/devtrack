const SLA_POLICY_HOURS = {
  critical: 24,
  high: 48,
  medium: 120,
  low: 240,
};

const SLA_STATUSES = ['on-track', 'at-risk', 'breached', 'met'];

const HOUR_MS = 60 * 60 * 1000;
const MAX_AT_RISK_WINDOW_MS = 24 * HOUR_MS;
const AT_RISK_RATIO = 0.25;

const getTargetHoursForPriority = (priority) =>
  SLA_POLICY_HOURS[priority] || SLA_POLICY_HOURS.medium;

/**
 * Compute SLA target hours and effective UTC deadline for an issue.
 * Custom dueDate overrides the policy-derived deadline.
 */
const computeSlaFields = ({ priority, createdAt, dueDate }) => {
  const targetHours = getTargetHoursForPriority(priority);
  const baseDate = createdAt ? new Date(createdAt) : new Date();
  const parsedDueDate = dueDate ? new Date(dueDate) : null;

  const slaDueAt = parsedDueDate
    ? parsedDueDate
    : new Date(baseDate.getTime() + targetHours * HOUR_MS);

  return {
    slaTargetHours: targetHours,
    slaDueAt,
  };
};

/**
 * Compute the at-risk threshold window in ms from the priority SLA target:
 * 25% of slaTargetHours, capped at 24 hours (critical=6h, high=12h, medium/low=24h).
 */
const getAtRiskWindowMs = (targetHours) => {
  const totalWindowMs = Math.max(0, (targetHours || SLA_POLICY_HOURS.medium) * HOUR_MS);
  return Math.min(MAX_AT_RISK_WINDOW_MS, totalWindowMs * AT_RISK_RATIO);
};

/**
 * Server-side authoritative SLA evaluation for an issue document or plain object.
 */
const evaluateSla = (issue, now = new Date()) => {
  const createdAt = issue.createdAt ? new Date(issue.createdAt) : new Date(now);
  const targetHours =
    issue.slaTargetHours || getTargetHoursForPriority(issue.priority);
  const slaDueAt = issue.slaDueAt
    ? new Date(issue.slaDueAt)
    : issue.dueDate
      ? new Date(issue.dueDate)
      : new Date(createdAt.getTime() + targetHours * HOUR_MS);

  const atRiskWindowMs = getAtRiskWindowMs(targetHours);
  const atRiskThresholdHours = Number((atRiskWindowMs / HOUR_MS).toFixed(1));

  if (issue.status === 'done') {
    const resolvedAt = issue.resolvedAt
      ? new Date(issue.resolvedAt)
      : issue.updatedAt
        ? new Date(issue.updatedAt)
        : new Date(now);
    const metDeadline = resolvedAt.getTime() <= slaDueAt.getTime();
    const resolutionHours = Number(
      Math.max(0, (resolvedAt.getTime() - createdAt.getTime()) / HOUR_MS).toFixed(1)
    );

    return {
      status: metDeadline ? 'met' : 'breached',
      targetHours,
      dueAt: slaDueAt.toISOString(),
      isCustomDueDate: Boolean(issue.dueDate),
      remainingMs: slaDueAt.getTime() - resolvedAt.getTime(),
      resolutionHours,
      atRiskThresholdHours,
    };
  }

  const remainingMs = slaDueAt.getTime() - now.getTime();
  let status = 'on-track';

  if (remainingMs < 0) {
    status = 'breached';
  } else if (remainingMs <= atRiskWindowMs) {
    status = 'at-risk';
  }

  return {
    status,
    targetHours,
    dueAt: slaDueAt.toISOString(),
    isCustomDueDate: Boolean(issue.dueDate),
    remainingMs,
    resolutionHours: null,
    atRiskThresholdHours,
  };
};

/**
 * Attach computed `sla` metadata to a Mongoose document or plain issue object.
 */
const serializeIssueWithSla = (issueDoc, now = new Date()) => {
  const plain =
    typeof issueDoc.toObject === 'function' ? issueDoc.toObject() : { ...issueDoc };
  plain.sla = evaluateSla(plain, now);
  return plain;
};

const buildDueAtMongoExpr = () => ({
  $ifNull: [
    '$slaDueAt',
    {
      $ifNull: [
        '$dueDate',
        {
          $add: [
            '$createdAt',
            {
              $multiply: [
                {
                  $ifNull: [
                    '$slaTargetHours',
                    {
                      $switch: {
                        branches: [
                          {
                            case: { $eq: ['$priority', 'critical'] },
                            then: SLA_POLICY_HOURS.critical,
                          },
                          {
                            case: { $eq: ['$priority', 'high'] },
                            then: SLA_POLICY_HOURS.high,
                          },
                          {
                            case: { $eq: ['$priority', 'medium'] },
                            then: SLA_POLICY_HOURS.medium,
                          },
                          {
                            case: { $eq: ['$priority', 'low'] },
                            then: SLA_POLICY_HOURS.low,
                          },
                        ],
                        default: SLA_POLICY_HOURS.medium,
                      },
                    },
                  ],
                },
                HOUR_MS,
              ],
            },
          ],
        },
      ],
    },
  ],
});

const buildAtRiskThresholdMongoExpr = () => ({
  $min: [
    MAX_AT_RISK_WINDOW_MS,
    {
      $multiply: [
        AT_RISK_RATIO,
        { $multiply: [{ $ifNull: ['$slaTargetHours', SLA_POLICY_HOURS.medium] }, HOUR_MS] },
      ],
    },
  ],
});

const buildResolvedAtMongoExpr = () => ({ $ifNull: ['$resolvedAt', '$updatedAt'] });

/**
 * Build a native MongoDB filter condition for `slaStatus` so filtering
 * executes inside MongoDB before pagination (.skip / .limit).
 */
const buildSlaMongoFilter = (slaStatus, now = new Date()) => {
  if (!slaStatus) return null;

  const dueExpr = buildDueAtMongoExpr();
  const resolvedExpr = buildResolvedAtMongoExpr();
  const thresholdExpr = buildAtRiskThresholdMongoExpr();
  const remainingExpr = { $subtract: [dueExpr, now] };

  if (slaStatus === 'met') {
    return {
      status: 'done',
      $expr: { $lte: [resolvedExpr, dueExpr] },
    };
  }

  if (slaStatus === 'breached') {
    return {
      $or: [
        {
          status: 'done',
          $expr: { $gt: [resolvedExpr, dueExpr] },
        },
        {
          status: { $ne: 'done' },
          $expr: { $lt: [dueExpr, now] },
        },
      ],
    };
  }

  if (slaStatus === 'at-risk') {
    return {
      status: { $ne: 'done' },
      $expr: {
        $and: [
          { $gte: [dueExpr, now] },
          { $lte: [remainingExpr, thresholdExpr] },
        ],
      },
    };
  }

  if (slaStatus === 'on-track') {
    return {
      status: { $ne: 'done' },
      $expr: { $gt: [remainingExpr, thresholdExpr] },
    };
  }

  return null;
};

module.exports = {
  SLA_POLICY_HOURS,
  SLA_STATUSES,
  HOUR_MS,
  MAX_AT_RISK_WINDOW_MS,
  AT_RISK_RATIO,
  getTargetHoursForPriority,
  computeSlaFields,
  evaluateSla,
  serializeIssueWithSla,
  buildDueAtMongoExpr,
  buildAtRiskThresholdMongoExpr,
  buildResolvedAtMongoExpr,
  buildSlaMongoFilter,
};
