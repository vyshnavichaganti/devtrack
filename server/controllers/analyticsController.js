const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Sprint = require('../models/Sprint');
const { SLA_POLICY_HOURS } = require('../services/slaService');

const HOUR_MS = 60 * 60 * 1000;
const MAX_AT_RISK_WINDOW_MS = 24 * HOUR_MS;
const AT_RISK_RATIO = 0.25;

const parseEndDate = (raw) => {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T23:59:59.999Z`);
  }
  return new Date(raw);
};

const roundOneDecimal = (num) =>
  num === null || num === undefined ? null : Number(num.toFixed(1));

/**
 * GET /api/analytics
 * Compute operational engineering analytics using MongoDB aggregation pipelines.
 */
const getAnalytics = async (req, res, next) => {
  try {
    const { project, sprint, startDate, endDate } = req.query;
    const now = new Date();

    const issueMatch = {};
    if (project) {
      issueMatch.project = new mongoose.Types.ObjectId(project);
    }
    if (sprint === 'unassigned') {
      issueMatch.sprint = null;
    } else if (sprint) {
      issueMatch.sprint = new mongoose.Types.ObjectId(sprint);
    }

    const parsedStart = startDate ? new Date(startDate) : null;
    const parsedEnd = parseEndDate(endDate);
    if (parsedStart || parsedEnd) {
      issueMatch.createdAt = {};
      if (parsedStart) issueMatch.createdAt.$gte = parsedStart;
      if (parsedEnd) issueMatch.createdAt.$lte = parsedEnd;
    }

    const effectiveDueAtExpr = {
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
                    HOUR_MS,
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    // Historical completed issues without resolvedAt fall back to updatedAt for SLA and resolution metrics
    const effectiveResolvedAtExpr = {
      $cond: [
        { $eq: ['$status', 'done'] },
        { $ifNull: ['$resolvedAt', '$updatedAt'] },
        null,
      ],
    };

    const slaThresholdExpr = {
      $min: [
        MAX_AT_RISK_WINDOW_MS,
        {
          $multiply: [
            AT_RISK_RATIO,
            { $multiply: [{ $ifNull: ['$slaTargetHours', SLA_POLICY_HOURS.medium] }, HOUR_MS] },
          ],
        },
      ],
    };

    const issuePipeline = [
      { $match: issueMatch },
      {
        $addFields: {
          _effectiveDueAt: effectiveDueAtExpr,
          _effectiveResolvedAt: effectiveResolvedAtExpr,
          _slaThresholdMs: slaThresholdExpr,
          _normalizedAssignee: {
            $let: {
              vars: {
                trimmed: { $trim: { input: { $ifNull: ['$assignee', ''] } } },
              },
              in: {
                $cond: [{ $eq: ['$$trimmed', ''] }, 'Unassigned', '$$trimmed'],
              },
            },
          },
        },
      },
      {
        $addFields: {
          _slaStatus: {
            $cond: [
              { $eq: ['$status', 'done'] },
              {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$_effectiveResolvedAt', null] },
                      { $lte: ['$_effectiveResolvedAt', '$_effectiveDueAt'] },
                    ],
                  },
                  'met',
                  'breached',
                ],
              },
              {
                $cond: [
                  { $lt: ['$_effectiveDueAt', now] },
                  'breached',
                  {
                    $cond: [
                      {
                        $lte: [
                          { $subtract: ['$_effectiveDueAt', now] },
                          '$_slaThresholdMs',
                        ],
                      },
                      'at-risk',
                      'on-track',
                    ],
                  },
                ],
              },
            ],
          },
          _resolutionHours: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'done'] },
                  { $ne: ['$createdAt', null] },
                  { $ne: ['$_effectiveResolvedAt', null] },
                  { $gte: ['$_effectiveResolvedAt', '$createdAt'] },
                ],
              },
              {
                $divide: [
                  { $subtract: ['$_effectiveResolvedAt', '$createdAt'] },
                  HOUR_MS,
                ],
              },
              null,
            ],
          },
        },
      },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalIssues: { $sum: 1 },
                openIssues: {
                  $sum: { $cond: [{ $ne: ['$status', 'done'] }, 1, 0] },
                },
                completedIssues: {
                  $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] },
                },
              },
            },
          ],
          byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          resolutionSummary: [
            { $match: { _resolutionHours: { $ne: null } } },
            {
              $group: {
                _id: null,
                averageHours: { $avg: '$_resolutionHours' },
                resolvedCount: { $sum: 1 },
                explicitResolvedAtCount: {
                  $sum: { $cond: [{ $ne: ['$resolvedAt', null] }, 1, 0] },
                },
                fallbackUpdatedAtCount: {
                  $sum: { $cond: [{ $eq: ['$resolvedAt', null] }, 1, 0] },
                },
              },
            },
          ],
          resolutionByPriority: [
            { $match: { _resolutionHours: { $ne: null } } },
            {
              $group: {
                _id: '$priority',
                averageHours: { $avg: '$_resolutionHours' },
                count: { $sum: 1 },
              },
            },
          ],
          dailyCreated: [
            { $match: { createdAt: { $ne: null } } },
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ],
          dailyCompleted: [
            { $match: { status: 'done', _effectiveResolvedAt: { $ne: null } } },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$_effectiveResolvedAt',
                  },
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ],
          workload: [
            {
              $group: {
                _id: '$_normalizedAssignee',
                total: { $sum: 1 },
                open: { $sum: { $cond: [{ $ne: ['$status', 'done'] }, 1, 0] } },
                completed: {
                  $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] },
                },
              },
            },
            { $sort: { open: -1, total: -1, _id: 1 } },
          ],
          sla: [{ $group: { _id: '$_slaStatus', count: { $sum: 1 } } }],
        },
      },
    ];

    const sprintMatch = {};
    if (project) {
      sprintMatch.project = new mongoose.Types.ObjectId(project);
    }
    if (sprint && sprint !== 'unassigned') {
      sprintMatch._id = new mongoose.Types.ObjectId(sprint);
    }

    const sprintIssueJoinConditions = [{ $eq: ['$sprint', '$$sprintId'] }];
    if (parsedStart) {
      sprintIssueJoinConditions.push({ $gte: ['$createdAt', parsedStart] });
    }
    if (parsedEnd) {
      sprintIssueJoinConditions.push({ $lte: ['$createdAt', parsedEnd] });
    }

    const sprintPipeline =
      sprint === 'unassigned'
        ? null
        : [
            { $match: sprintMatch },
            { $sort: { startDate: -1, createdAt: -1 } },
            {
              $lookup: {
                from: 'projects',
                localField: 'project',
                foreignField: '_id',
                as: 'projectDoc',
              },
            },
            {
              $lookup: {
                from: 'issues',
                let: { sprintId: '$_id' },
                pipeline: [
                  { $match: { $expr: { $and: sprintIssueJoinConditions } } },
                  { $project: { status: 1, storyPoints: 1 } },
                ],
                as: 'sprintIssues',
              },
            },
            {
              $project: {
                name: 1,
                status: 1,
                startDate: 1,
                endDate: 1,
                projectName: {
                  $ifNull: [{ $arrayElemAt: ['$projectDoc.name', 0] }, 'Project'],
                },
                totalIssues: { $size: '$sprintIssues' },
                completedIssues: {
                  $size: {
                    $filter: {
                      input: '$sprintIssues',
                      as: 'it',
                      cond: { $eq: ['$$it.status', 'done'] },
                    },
                  },
                },
                totalStoryPoints: {
                  $sum: {
                    $map: {
                      input: '$sprintIssues',
                      as: 'it',
                      in: { $ifNull: ['$$it.storyPoints', 0] },
                    },
                  },
                },
                completedStoryPoints: {
                  $sum: {
                    $map: {
                      input: '$sprintIssues',
                      as: 'it',
                      in: {
                        $cond: [
                          { $eq: ['$$it.status', 'done'] },
                          { $ifNull: ['$$it.storyPoints', 0] },
                          0,
                        ],
                      },
                    },
                  },
                },
              },
            },
          ];

    const [issueResults, sprintResults] = await Promise.all([
      Issue.aggregate(issuePipeline),
      sprintPipeline ? Sprint.aggregate(sprintPipeline) : Promise.resolve([]),
    ]);

    const facet = issueResults[0] || {};
    const totals = facet.totals?.[0] || {
      totalIssues: 0,
      openIssues: 0,
      completedIssues: 0,
    };

    const byPriority = { low: 0, medium: 0, high: 0, critical: 0 };
    for (const row of facet.byPriority || []) {
      if (row._id in byPriority) byPriority[row._id] = row.count;
    }

    const byStatus = { todo: 0, 'in-progress': 0, done: 0 };
    for (const row of facet.byStatus || []) {
      if (row._id in byStatus) byStatus[row._id] = row.count;
    }

    const resSummary = facet.resolutionSummary?.[0] || {
      averageHours: null,
      resolvedCount: 0,
      explicitResolvedAtCount: 0,
      fallbackUpdatedAtCount: 0,
    };
    const excludedCount = Math.max(0, totals.completedIssues - resSummary.resolvedCount);

    const resolutionByPriority = { low: null, medium: null, high: null, critical: null };
    for (const row of facet.resolutionByPriority || []) {
      if (row._id in resolutionByPriority) {
        resolutionByPriority[row._id] = roundOneDecimal(row.averageHours);
      }
    }

    const trendMap = new Map();
    for (const row of facet.dailyCreated || []) {
      trendMap.set(row._id, { date: row._id, created: row.count, completed: 0 });
    }
    for (const row of facet.dailyCompleted || []) {
      const existing = trendMap.get(row._id) || {
        date: row._id,
        created: 0,
        completed: 0,
      };
      existing.completed = row.count;
      trendMap.set(row._id, existing);
    }
    const trends = Array.from(trendMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    let unassignedCount = 0;
    const assignees = (facet.workload || []).map((row) => {
      if (row._id === 'Unassigned') {
        unassignedCount = row.total;
      }
      return {
        assignee: row._id,
        total: row.total,
        open: row.open,
        completed: row.completed,
      };
    });

    const slaCounts = { 'on-track': 0, 'at-risk': 0, breached: 0, met: 0 };
    for (const row of facet.sla || []) {
      if (row._id in slaCounts) slaCounts[row._id] = row.count;
    }

    const completedWithSla = slaCounts.met + slaCounts.breached;
    const compliancePercentage =
      completedWithSla > 0
        ? Math.round((slaCounts.met / completedWithSla) * 100)
        : null;

    let completedSprints = 0;
    let activeSprints = 0;
    let plannedSprints = 0;
    let totalStoryPoints = 0;
    let completedStoryPoints = 0;

    const sprintItems = sprintResults.map((sp) => {
      if (sp.status === 'completed') completedSprints += 1;
      else if (sp.status === 'active') activeSprints += 1;
      else plannedSprints += 1;

      totalStoryPoints += sp.totalStoryPoints || 0;
      completedStoryPoints += sp.completedStoryPoints || 0;

      const completionPercentage =
        sp.totalIssues > 0
          ? Math.round((sp.completedIssues / sp.totalIssues) * 100)
          : 0;

      return {
        _id: sp._id,
        name: sp.name,
        projectName: sp.projectName,
        status: sp.status,
        startDate: sp.startDate,
        endDate: sp.endDate,
        totalIssues: sp.totalIssues,
        completedIssues: sp.completedIssues,
        completionPercentage,
        totalStoryPoints: sp.totalStoryPoints,
        completedStoryPoints: sp.completedStoryPoints,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        issueStats: {
          totalIssues: totals.totalIssues,
          openIssues: totals.openIssues,
          completedIssues: totals.completedIssues,
          byPriority,
          byStatus,
        },
        resolution: {
          averageHours: roundOneDecimal(resSummary.averageHours),
          resolvedCount: resSummary.resolvedCount,
          excludedCount,
          explicitResolvedAtCount: resSummary.explicitResolvedAtCount,
          fallbackUpdatedAtCount: resSummary.fallbackUpdatedAtCount,
          byPriority: resolutionByPriority,
          trends,
        },
        workload: {
          unassignedCount,
          assignees,
        },
        sprints: {
          totalSprints: sprintItems.length,
          activeSprints,
          completedSprints,
          plannedSprints,
          totalStoryPoints,
          completedStoryPoints,
          items: sprintItems,
        },
        sla: {
          onTrack: slaCounts['on-track'],
          atRisk: slaCounts['at-risk'],
          breached: slaCounts.breached,
          met: slaCounts.met,
          compliancePercentage,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getAnalytics };
