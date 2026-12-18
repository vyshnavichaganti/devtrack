const Counter = require('../models/Counter');
const Issue = require('../models/Issue');

const ISSUE_COUNTER_ID = 'issue';
const ISSUE_KEY_PREFIX = 'DEV';
const BASE_ISSUE_NUMBER = 100;
const ISSUE_KEY_PATTERN = /^DEV-(\d+)$/i;

let migrationPromise = null;

const formatIssueKey = (seqNumber) => `${ISSUE_KEY_PREFIX}-${seqNumber}`;

const computeMaxExistingIssueNumber = async () => {
  const existingKeys = await Issue.find({ issueKey: /^DEV-\d+$/i })
    .select('issueKey')
    .lean();

  let maxNumber = BASE_ISSUE_NUMBER;
  for (const doc of existingKeys) {
    const match = ISSUE_KEY_PATTERN.exec(doc.issueKey || '');
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isInteger(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  return maxNumber;
};

const ensureIssueCounterSeeded = async (minSeq = BASE_ISSUE_NUMBER) => {
  const maxExisting = Math.max(minSeq, await computeMaxExistingIssueNumber());

  await Counter.findOneAndUpdate(
    { _id: ISSUE_COUNTER_ID },
    { $setOnInsert: { seq: maxExisting } },
    { upsert: true, returnDocument: 'after' }
  );

  // Guard against a pre-existing counter lagging behind backfilled keys
  const current = await Counter.findOneAndUpdate(
    { _id: ISSUE_COUNTER_ID },
    { $max: { seq: maxExisting } },
    { returnDocument: 'after' }
  );

  return current;
};

/**
 * Atomically allocate the next workspace-wide unique issue key (DEV-101, DEV-102, ...).
 * Concurrency-safe across simultaneous issue creations.
 */
const getNextIssueKey = async () => {
  let counter = await Counter.findOneAndUpdate(
    { _id: ISSUE_COUNTER_ID },
    { $inc: { seq: 1 } },
    { returnDocument: 'after' }
  );

  if (!counter) {
    await ensureIssueCounterSeeded();
    counter = await Counter.findOneAndUpdate(
      { _id: ISSUE_COUNTER_ID },
      { $inc: { seq: 1 } },
      { returnDocument: 'after' }
    );
  }

  return formatIssueKey(counter.seq);
};

/**
 * Non-destructive, idempotent backfill assigning sequential DEV-1xx keys
 * to any legacy issues missing `issueKey`, preserving existing timestamps and _ids.
 */
const backfillMissingIssueKeys = async () => {
  const missingFilter = {
    $or: [{ issueKey: { $exists: false } }, { issueKey: null }, { issueKey: '' }],
  };

  const missingIssues = await Issue.find(missingFilter)
    .sort({ createdAt: 1, _id: 1 })
    .select('_id')
    .lean();

  if (missingIssues.length === 0) {
    await ensureIssueCounterSeeded();
    return { migratedCount: 0, assignedKeys: [] };
  }

  await ensureIssueCounterSeeded();

  const reserved = await Counter.findOneAndUpdate(
    { _id: ISSUE_COUNTER_ID },
    { $inc: { seq: missingIssues.length } },
    { returnDocument: 'after' }
  );

  const startSeq = reserved.seq - missingIssues.length + 1;
  const assignedKeys = [];
  const operations = missingIssues.map((doc, index) => {
    const issueKey = formatIssueKey(startSeq + index);
    assignedKeys.push({ _id: String(doc._id), issueKey });
    return {
      updateOne: {
        filter: { _id: doc._id, ...missingFilter },
        update: { $set: { issueKey } },
      },
    };
  });

  const result = await Issue.collection.bulkWrite(operations, { ordered: false });

  return {
    migratedCount: result.modifiedCount || 0,
    assignedKeys,
  };
};

const ensureIssueKeysMigrated = async () => {
  if (!migrationPromise) {
    migrationPromise = backfillMissingIssueKeys().catch((error) => {
      migrationPromise = null;
      throw error;
    });
  }
  return migrationPromise;
};

const resetIssueKeyMigrationState = () => {
  migrationPromise = null;
};

module.exports = {
  ISSUE_COUNTER_ID,
  ISSUE_KEY_PREFIX,
  BASE_ISSUE_NUMBER,
  ISSUE_KEY_PATTERN,
  formatIssueKey,
  getNextIssueKey,
  backfillMissingIssueKeys,
  ensureIssueKeysMigrated,
  resetIssueKeyMigrationState,
};
