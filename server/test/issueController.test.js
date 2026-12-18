const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const Issue = require('../models/Issue');
const Project = require('../models/Project');
const Sprint = require('../models/Sprint');
const IssueActivity = require('../models/IssueActivity');
const { updateIssue } = require('../controllers/issueController');
const { validateIssueQuery } = require('../middleware/validationMiddleware');

const ORIGINALS = {
  issueFindById: Issue.findById,
  projectExists: Project.exists,
  sprintFindById: Sprint.findById,
  activityInsertMany: IssueActivity.insertMany,
};

const PROJECT_A = '64f00000000000000000000a';
const PROJECT_B = '64f00000000000000000000b';
const SPRINT_A = '64f00000000000000000001a';
const SPRINT_B = '64f00000000000000000001b';
const ISSUE_ID = '64f000000000000000000099';

function createIssueDoc({ project = PROJECT_A, sprint = null } = {}) {
  const doc = {
    _id: ISSUE_ID,
    issueKey: 'DEV-101',
    title: 'Sample issue',
    description: 'Initial description',
    status: 'todo',
    priority: 'medium',
    assignee: '',
    project,
    sprint,
    storyPoints: null,
    dueDate: null,
    slaTargetHours: 120,
    slaDueAt: new Date(Date.now() + 120 * 3600 * 1000),
    createdAt: new Date(),
    updatedAt: new Date(),
    stepsToReproduce: '',
    expectedBehavior: '',
    actualBehavior: '',
    environment: { browser: '', operatingSystem: '', device: '', appVersion: '' },
    developmentLinks: [],
    saveCalled: false,
    async save() {
      doc.saveCalled = true;
      return doc;
    },
    async populate() {
      return doc;
    },
  };
  return doc;
}

async function runUpdateIssue(existingDoc, body) {
  Issue.findById = () => ({
    populate: async () => existingDoc,
  });

  const req = {
    params: { id: existingDoc._id },
    body,
  };
  let statusCode = null;
  let jsonBody = null;
  let nextErr = null;

  const res = {
    status(code) {
      statusCode = code;
      return res;
    },
    json(payload) {
      jsonBody = payload;
      return res;
    },
  };

  await updateIssue(req, res, (err) => {
    nextErr = err;
  });

  return { statusCode, jsonBody, nextErr };
}

afterEach(() => {
  Issue.findById = ORIGINALS.issueFindById;
  Project.exists = ORIGINALS.projectExists;
  Sprint.findById = ORIGINALS.sprintFindById;
  IssueActivity.insertMany = ORIGINALS.activityInsertMany;
});

describe('issueController.updateIssue — cross-project sprint integrity', () => {
  it('rejects moving an issue to another project while retaining its old sprint explicitly', async () => {
    const doc = createIssueDoc({
      project: PROJECT_A,
      sprint: { _id: SPRINT_A, name: 'Sprint A' },
    });

    Project.exists = async ({ _id }) => _id === PROJECT_B;
    Sprint.findById = async (id) =>
      id === SPRINT_A
        ? { _id: SPRINT_A, name: 'Sprint A', project: PROJECT_A, status: 'active' }
        : null;

    let insertedActivities = 0;
    IssueActivity.insertMany = async () => {
      insertedActivities += 1;
    };

    const { statusCode, nextErr } = await runUpdateIssue(doc, {
      project: PROJECT_B,
      sprint: SPRINT_A,
    });

    assert.equal(statusCode, null);
    assert.ok(nextErr);
    assert.equal(nextErr.statusCode, 400);
    assert.match(nextErr.message, /does not belong to the issue's project/i);
    assert.equal(doc.saveCalled, false);
    assert.equal(insertedActivities, 0);
  });

  it('rejects moving an issue to another project when sprint is omitted on an assigned issue', async () => {
    const doc = createIssueDoc({
      project: PROJECT_A,
      sprint: { _id: SPRINT_A, name: 'Sprint A' },
    });

    Project.exists = async () => true;

    const { nextErr } = await runUpdateIssue(doc, {
      project: PROJECT_B,
    });

    assert.ok(nextErr);
    assert.equal(nextErr.statusCode, 400);
    assert.match(nextErr.message, /clear or update the sprint/i);
    assert.equal(doc.saveCalled, false);
  });

  it('allows moving an issue to another project with a sprint belonging to the destination project', async () => {
    const doc = createIssueDoc({
      project: PROJECT_A,
      sprint: { _id: SPRINT_A, name: 'Sprint A' },
    });

    Project.exists = async ({ _id }) => _id === PROJECT_B;
    Sprint.findById = async (id) =>
      id === SPRINT_B
        ? { _id: SPRINT_B, name: 'Sprint B', project: PROJECT_B, status: 'active' }
        : null;

    let recordedActivities = [];
    IssueActivity.insertMany = async (list) => {
      recordedActivities = list;
    };

    const { statusCode, jsonBody, nextErr } = await runUpdateIssue(doc, {
      project: PROJECT_B,
      sprint: SPRINT_B,
    });

    assert.equal(nextErr, null);
    assert.equal(statusCode, 200);
    assert.equal(jsonBody.success, true);
    assert.equal(doc.project, PROJECT_B);
    assert.equal(doc.sprint, SPRINT_B);
    assert.equal(doc.saveCalled, true);
    assert.ok(recordedActivities.some((a) => a.type === 'sprint_change'));
  });

  it('allows moving an issue without a sprint to another project, and clearing sprint while moving', async () => {
    Project.exists = async ({ _id }) => _id === PROJECT_B;
    IssueActivity.insertMany = async () => {};

    const unassignedDoc = createIssueDoc({ project: PROJECT_A, sprint: null });
    const res1 = await runUpdateIssue(unassignedDoc, { project: PROJECT_B });
    assert.equal(res1.nextErr, null);
    assert.equal(res1.statusCode, 200);
    assert.equal(unassignedDoc.project, PROJECT_B);
    assert.equal(unassignedDoc.sprint, null);

    const assignedDoc = createIssueDoc({
      project: PROJECT_A,
      sprint: { _id: SPRINT_A, name: 'Sprint A' },
    });
    const res2 = await runUpdateIssue(assignedDoc, {
      project: PROJECT_B,
      sprint: null,
    });
    assert.equal(res2.nextErr, null);
    assert.equal(res2.statusCode, 200);
    assert.equal(assignedDoc.project, PROJECT_B);
    assert.equal(assignedDoc.sprint, null);
  });

  it('rejects invalid sprint/project combinations (nonexistent sprint 404 and completed destination sprint 400)', async () => {
    const doc = createIssueDoc({ project: PROJECT_A, sprint: null });
    Project.exists = async () => true;

    Sprint.findById = async () => null;
    const missingRes = await runUpdateIssue(doc, {
      project: PROJECT_B,
      sprint: SPRINT_B,
    });
    assert.equal(missingRes.nextErr.statusCode, 404);
    assert.equal(doc.saveCalled, false);

    Sprint.findById = async () => ({
      _id: SPRINT_B,
      name: 'Sprint B',
      project: PROJECT_B,
      status: 'completed',
    });
    const completedRes = await runUpdateIssue(doc, {
      project: PROJECT_B,
      sprint: SPRINT_B,
    });
    assert.equal(completedRes.nextErr.statusCode, 400);
    assert.match(completedRes.nextErr.message, /completed sprint/i);
    assert.equal(doc.saveCalled, false);
  });

  it('preserves unchanged valid sprint assignment when updating unrelated fields', async () => {
    const doc = createIssueDoc({
      project: PROJECT_A,
      sprint: { _id: SPRINT_A, name: 'Sprint A' },
    });
    let sprintLookupCalled = false;
    Sprint.findById = async () => {
      sprintLookupCalled = true;
      return null;
    };
    IssueActivity.insertMany = async () => {};

    const { statusCode, nextErr } = await runUpdateIssue(doc, {
      title: 'Updated issue title',
      sprint: SPRINT_A,
    });

    assert.equal(nextErr, null);
    assert.equal(statusCode, 200);
    assert.equal(sprintLookupCalled, false);
    assert.equal(doc.sprint, SPRINT_A);
    assert.equal(doc.title, 'Updated issue title');
  });
});

describe('validationMiddleware.validateIssueQuery — search length limits', () => {
  const runQueryMiddleware = (search) =>
    new Promise((resolve) => {
      validateIssueQuery({ query: { search } }, {}, (err) => resolve(err || null));
    });

  it('rejects search queries exceeding 200 characters with HTTP 400', async () => {
    const err = await runQueryMiddleware('a'.repeat(201));
    assert.ok(err);
    assert.equal(err.statusCode, 400);
    assert.match(err.message, /200 characters/i);
  });

  it('accepts search queries up to 200 trimmed characters', async () => {
    const err = await runQueryMiddleware(`  ${'a'.repeat(200)}  `);
    assert.equal(err, null);
  });
});
