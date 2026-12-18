const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { startTestDb, clearTestDb, stopTestDb } = require('../helpers/testDb');
const Issue = require('../../models/Issue');
const IssueActivity = require('../../models/IssueActivity');
const Project = require('../../models/Project');

let app;

async function createTestProject(overrides = {}) {
  const res = await request(app)
    .post('/api/projects')
    .send({
      name: overrides.name || 'DevTrack Core',
      description: overrides.description || 'Integration test project',
    })
    .expect(201);
  return res.body.data;
}

describe('DevTrack API Integration Tests (Supertest + MongoMemoryServer)', () => {
  before(async () => {
    const setup = await startTestDb();
    app = setup.app;
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  after(async () => {
    await stopTestDb();
  });

  describe('A. Issue management', () => {
    it('creates, retrieves by ID and DEV key, updates, lists, and deletes an issue', async () => {
      const project = await createTestProject();

      const createRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Fix auth token expiry handling',
          description: 'Tokens expire prematurely under clock skew.',
          priority: 'high',
          status: 'todo',
          assignee: 'Asha',
          project: project._id,
        })
        .expect(201);

      const created = createRes.body.data;
      assert.equal(createRes.body.success, true);
      assert.equal(created.issueKey, 'DEV-101');
      assert.equal(created.title, 'Fix auth token expiry handling');
      assert.equal(created.priority, 'high');
      assert.equal(created.sla?.targetHours, 48);

      const byId = await request(app).get(`/api/issues/${created._id}`).expect(200);
      assert.equal(byId.body.data.issueKey, 'DEV-101');

      const byKey = await request(app).get(`/api/issues/key/${created.issueKey}`).expect(200);
      assert.equal(byKey.body.data._id, created._id);

      const listRes = await request(app)
        .get(`/api/issues?project=${project._id}&search=DEV-101`)
        .expect(200);
      assert.equal(listRes.body.pagination.total, 1);
      assert.equal(listRes.body.data[0]._id, created._id);

      const updateRes = await request(app)
        .put(`/api/issues/${created._id}`)
        .send({ title: 'Fix JWT clock skew expiry', priority: 'critical' })
        .expect(200);
      assert.equal(updateRes.body.data.title, 'Fix JWT clock skew expiry');
      assert.equal(updateRes.body.data.priority, 'critical');
      assert.equal(updateRes.body.data.issueKey, 'DEV-101');

      await request(app).delete(`/api/issues/${created._id}`).expect(200);
      await request(app).get(`/api/issues/${created._id}`).expect(404);
    });

    it('rejects missing required fields and invalid payloads with HTTP 400/404', async () => {
      const project = await createTestProject();

      const missingTitle = await request(app)
        .post('/api/issues')
        .send({ project: project._id })
        .expect(400);
      assert.equal(missingTitle.body.success, false);
      assert.match(missingTitle.body.message, /Issue title is required/i);

      const missingProject = await request(app)
        .post('/api/issues')
        .send({ title: 'Missing project issue' })
        .expect(400);
      assert.equal(missingProject.body.success, false);
      assert.match(missingProject.body.message, /Project reference is required/i);

      const badEnum = await request(app)
        .post('/api/issues')
        .send({ title: 'Bad enum', project: project._id, priority: 'urgent' })
        .expect(400);
      assert.equal(badEnum.body.success, false);
      assert.match(badEnum.body.message, /Priority must be one of/i);

      const nonexistentProject = await request(app)
        .post('/api/issues')
        .send({
          title: 'Orphan issue',
          project: new mongoose.Types.ObjectId().toString(),
        })
        .expect(404);
      assert.equal(nonexistentProject.body.success, false);
      assert.match(nonexistentProject.body.message, /Referenced project not found/i);

      const invalidIdRes = await request(app).get('/api/issues/not-an-object-id').expect(400);
      assert.equal(invalidIdRes.body.success, false);
      assert.match(invalidIdRes.body.message, /Invalid id format/i);
    });

    it('prevents client-supplied issueKey overrides on creation and updates', async () => {
      const project = await createTestProject();

      const first = await request(app)
        .post('/api/issues')
        .send({
          title: 'Spoof attempt one',
          project: project._id,
          issueKey: 'DEV-999',
        })
        .expect(201);
      assert.equal(first.body.data.issueKey, 'DEV-101');

      const updated = await request(app)
        .put(`/api/issues/${first.body.data._id}`)
        .send({
          title: 'Spoof update attempt',
          issueKey: 'DEV-888',
        })
        .expect(200);
      assert.equal(updated.body.data.issueKey, 'DEV-101');

      const persisted = await Issue.findById(first.body.data._id).select('issueKey title').lean();
      assert.equal(persisted.issueKey, 'DEV-101');
      assert.equal(persisted.title, 'Spoof update attempt');
    });

    it('generates unique sequential DEV-### keys under concurrent creation', async () => {
      const project = await createTestProject();

      const requests = Array.from({ length: 6 }, (_, idx) =>
        request(app)
          .post('/api/issues')
          .send({
            title: `Concurrent issue ${idx + 1}`,
            project: project._id,
            priority: 'medium',
          })
      );

      const responses = await Promise.all(requests);
      for (const res of responses) {
        assert.equal(res.status, 201);
        assert.match(res.body.data.issueKey, /^DEV-\d+$/);
      }

      const expectedKeys = [
        'DEV-101',
        'DEV-102',
        'DEV-103',
        'DEV-104',
        'DEV-105',
        'DEV-106',
      ];
      const keys = responses.map((r) => r.body.data.issueKey).sort();
      assert.deepEqual(keys, expectedKeys);

      const dbIssues = await Issue.find({ project: project._id }).select('issueKey').lean();
      assert.equal(dbIssues.length, 6);
      assert.deepEqual(
        dbIssues.map((doc) => doc.issueKey).sort(),
        expectedKeys
      );
    });
  });

  describe('B. Resolution tracking', () => {
    it('sets resolvedAt on completion, clears it on reopen, and persists changes in MongoDB', async () => {
      const project = await createTestProject();

      const created = await request(app)
        .post('/api/issues')
        .send({
          title: 'Track resolution lifecycle',
          project: project._id,
          status: 'todo',
        })
        .expect(201);
      assert.equal(created.body.data.resolvedAt, null);

      const completed = await request(app)
        .put(`/api/issues/${created.body.data._id}`)
        .send({ status: 'done' })
        .expect(200);
      assert.ok(completed.body.data.resolvedAt);
      assert.equal(completed.body.data.sla.status, 'met');

      const persistedDone = await request(app)
        .get(`/api/issues/${created.body.data._id}`)
        .expect(200);
      assert.equal(persistedDone.body.data.resolvedAt, completed.body.data.resolvedAt);

      const reopened = await request(app)
        .put(`/api/issues/${created.body.data._id}`)
        .send({ status: 'in-progress' })
        .expect(200);
      assert.equal(reopened.body.data.resolvedAt, null);

      const persistedReopened = await request(app)
        .get(`/api/issues/${created.body.data._id}`)
        .expect(200);
      assert.equal(persistedReopened.body.data.resolvedAt, null);
    });
  });

  describe('C. Bug reports', () => {
    it('persists structured bug reports and validates invalid environment or payload shapes', async () => {
      const project = await createTestProject();

      const validRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Login button unresponsive',
          project: project._id,
          stepsToReproduce: '1. Open login\n2. Click Login',
          expectedBehavior: 'Redirect to dashboard',
          actualBehavior: 'Nothing happens',
          environment: {
            browser: 'Chrome 131',
            operatingSystem: 'Windows 11',
            device: 'Desktop',
            appVersion: 'v2.4.0',
          },
        })
        .expect(201);

      const fetched = await request(app)
        .get(`/api/issues/${validRes.body.data._id}`)
        .expect(200);
      assert.equal(fetched.body.data.stepsToReproduce, '1. Open login\n2. Click Login');
      assert.equal(fetched.body.data.expectedBehavior, 'Redirect to dashboard');
      assert.equal(fetched.body.data.actualBehavior, 'Nothing happens');
      assert.deepEqual(fetched.body.data.environment, {
        browser: 'Chrome 131',
        operatingSystem: 'Windows 11',
        device: 'Desktop',
        appVersion: 'v2.4.0',
      });

      // Partial environment update preserves existing subfields and persists
      const partialEnv = await request(app)
        .put(`/api/issues/${validRes.body.data._id}`)
        .send({ environment: { browser: 'Firefox 133' } })
        .expect(200);
      assert.equal(partialEnv.body.data.environment.browser, 'Firefox 133');
      assert.equal(partialEnv.body.data.environment.operatingSystem, 'Windows 11');

      const afterPartial = await request(app)
        .get(`/api/issues/${validRes.body.data._id}`)
        .expect(200);
      assert.deepEqual(afterPartial.body.data.environment, {
        browser: 'Firefox 133',
        operatingSystem: 'Windows 11',
        device: 'Desktop',
        appVersion: 'v2.4.0',
      });

      // Missing title
      const missingBugTitle = await request(app)
        .post('/api/issues')
        .send({ project: project._id, stepsToReproduce: 'Step 1' })
        .expect(400);
      assert.equal(missingBugTitle.body.success, false);
      assert.match(missingBugTitle.body.message, /Issue title is required/i);

      // Invalid environment type
      const badEnvType = await request(app)
        .post('/api/issues')
        .send({
          title: 'Bad env type',
          project: project._id,
          environment: 'Chrome 131',
        })
        .expect(400);
      assert.equal(badEnvType.body.success, false);
      assert.match(badEnvType.body.message, /Environment must be a JSON object/i);

      // Unexpected nested environment key
      const extraEnvKey = await request(app)
        .post('/api/issues')
        .send({
          title: 'Extra env key',
          project: project._id,
          environment: { unknownField: 'abc' },
        })
        .expect(400);
      assert.equal(extraEnvKey.body.success, false);
      assert.match(extraEnvKey.body.message, /Unexpected environment property: unknownField/i);

      // Oversized appVersion (> 50 chars)
      const oversizedVersion = await request(app)
        .post('/api/issues')
        .send({
          title: 'Long version string',
          project: project._id,
          environment: { appVersion: 'v'.repeat(51) },
        })
        .expect(400);
      assert.equal(oversizedVersion.body.success, false);
      assert.match(oversizedVersion.body.message, /App version cannot exceed 50 characters/i);

      // Non-object request payload
      const arrayPayload = await request(app)
        .post('/api/issues')
        .send(['not-an-object'])
        .expect(400);
      assert.equal(arrayPayload.body.success, false);
      assert.match(arrayPayload.body.message, /Request body must be a JSON object/i);
    });
  });

  describe('D. GitHub links', () => {
    it('accepts valid HTTPS GitHub links, rejects invalid URLs, and enforces the 20-link cap', async () => {
      const project = await createTestProject();
      const issueRes = await request(app)
        .post('/api/issues')
        .send({ title: 'Link PRs and commits', project: project._id })
        .expect(201);
      const issueId = issueRes.body.data._id;

      // Invalid URLs rejected
      for (const badPayload of [
        { type: 'pull_request', url: 'http://github.com/org/repo/pull/1' },
        { type: 'pull_request', url: 'https://evil.com/org/repo/pull/1' },
        { type: 'pull_request', url: 'https://user:pass@github.com/org/repo/pull/1' },
        { type: 'pull_request', url: 'https://github.com/org/repo/issues/1' },
        { type: 'commit', url: 'https://github.com/org/repo/commit/nothex' },
      ]) {
        const badLinkRes = await request(app)
          .post(`/api/issues/${issueId}/links`)
          .send(badPayload)
          .expect(400);
        assert.equal(badLinkRes.body.success, false);
        assert.match(badLinkRes.body.message, /GitHub|HTTPS|credentials|pull request|commit/i);
      }

      // Attach valid PR link
      const prRes = await request(app)
        .post(`/api/issues/${issueId}/links`)
        .send({
          type: 'pull_request',
          url: 'https://github.com/vyshnavichaganti/devtrack/pull/1/',
          title: 'Initial PR',
          status: 'open',
        })
        .expect(201);
      assert.equal(prRes.body.data.reference, '#1');

      // Duplicate link rejected with 409
      const dupLinkRes = await request(app)
        .post(`/api/issues/${issueId}/links`)
        .send({
          type: 'pull_request',
          url: 'https://github.com/vyshnavichaganti/devtrack/pull/1',
        })
        .expect(409);
      assert.equal(dupLinkRes.body.success, false);
      assert.match(dupLinkRes.body.message, /already linked/i);

      // Fill remaining 19 slots cleanly (total = 20)
      for (let i = 2; i <= 20; i += 1) {
        const res = await request(app)
          .post(`/api/issues/${issueId}/links`)
          .send({
            type: 'pull_request',
            url: `https://github.com/vyshnavichaganti/devtrack/pull/${i}`,
            status: 'merged',
          })
          .expect(201);
        assert.equal(res.body.data.reference, `#${i}`);
      }

      // 21st link exceeds maximum of 20
      const overflowRes = await request(app)
        .post(`/api/issues/${issueId}/links`)
        .send({
          type: 'commit',
          url: 'https://github.com/vyshnavichaganti/devtrack/commit/abcdef1',
        })
        .expect(400);
      assert.match(overflowRes.body.message, /20 development links/i);

      // Deleting one link preserves the other 19
      await request(app)
        .delete(`/api/issues/${issueId}/links/${prRes.body.data._id}`)
        .expect(200);
      const afterDelete = await request(app).get(`/api/issues/${issueId}`).expect(200);
      assert.equal(afterDelete.body.data.developmentLinks.length, 19);
    });
  });

  describe('E. Conflict protection', () => {
    it('enforces 409 on project deletion with issues, cross-project sprint checks, and completed sprint rules', async () => {
      const projA = await createTestProject({ name: 'Project Alpha' });
      const projB = await createTestProject({ name: 'Project Beta' });

      const sprintARes = await request(app)
        .post('/api/sprints')
        .send({
          name: 'Alpha Sprint 1',
          project: projA._id,
          status: 'active',
          startDate: '2026-12-01T00:00:00.000Z',
          endDate: '2026-12-15T23:59:59.000Z',
        })
        .expect(201);
      const sprintA = sprintARes.body.data;

      // Creating a sprint directly as completed is rejected
      const completedCreateRes = await request(app)
        .post('/api/sprints')
        .send({
          name: 'Beta Completed',
          project: projB._id,
          status: 'completed',
          startDate: '2026-12-01T00:00:00.000Z',
          endDate: '2026-12-15T23:59:59.000Z',
        })
        .expect(400);
      assert.equal(completedCreateRes.body.success, false);
      assert.match(completedCreateRes.body.message, /cannot be created directly as completed/i);

      // Create issue in Project A assigned to Sprint A
      const issueRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Alpha Sprint task',
          project: projA._id,
          sprint: sprintA._id,
          status: 'todo',
        })
        .expect(201);
      const issueId = issueRes.body.data._id;

      // Project deletion blocked (409) specifically because of linked issues
      const projIssueConflict = await request(app)
        .delete(`/api/projects/${projA._id}`)
        .expect(409);
      assert.equal(projIssueConflict.body.success, false);
      assert.match(projIssueConflict.body.message, /still has 1 associated issue\(s\)/i);

      // Cross-project sprint assignment rejected on POST & PUT
      const crossPostRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Cross project post',
          project: projB._id,
          sprint: sprintA._id,
        })
        .expect(400);
      assert.equal(crossPostRes.body.success, false);
      assert.match(crossPostRes.body.message, /does not belong to the issue's project/i);

      const crossPutRes = await request(app)
        .put(`/api/issues/${issueId}`)
        .send({ project: projB._id, sprint: sprintA._id })
        .expect(400);
      assert.equal(crossPutRes.body.success, false);
      assert.match(crossPutRes.body.message, /does not belong to the issue's project/i);

      // Completed sprint rule: cannot complete Sprint A while todo issue remains (409)
      const completeBlocked = await request(app)
        .put(`/api/sprints/${sprintA._id}`)
        .send({ status: 'completed' })
        .expect(409);
      assert.equal(completeBlocked.body.success, false);
      assert.match(completeBlocked.body.message, /unfinished issue/i);

      // Mark issue done, then complete Sprint A cleanly
      await request(app)
        .put(`/api/issues/${issueId}`)
        .send({ status: 'done' })
        .expect(200);
      const completedSprint = await request(app)
        .put(`/api/sprints/${sprintA._id}`)
        .send({ status: 'completed' })
        .expect(200);
      assert.equal(completedSprint.body.data.status, 'completed');

      // Cannot assign new issues to a completed sprint
      const lateAssignRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Late issue for completed sprint',
          project: projA._id,
          sprint: sprintA._id,
        })
        .expect(400);
      assert.equal(lateAssignRes.body.success, false);
      assert.match(lateAssignRes.body.message, /completed sprint/i);

      // Deleting issue clears issue blocker, leaving sprint blocker (409), then deleting Sprint A allows deleting Project A
      await request(app).delete(`/api/issues/${issueId}`).expect(200);
      const projSprintConflict = await request(app)
        .delete(`/api/projects/${projA._id}`)
        .expect(409);
      assert.equal(projSprintConflict.body.success, false);
      assert.match(projSprintConflict.body.message, /still has 1 sprint\(s\)/i);

      await request(app).delete(`/api/sprints/${sprintA._id}`).expect(200);
      await request(app).delete(`/api/projects/${projA._id}`).expect(200);

      const remainingProjA = await Project.findById(projA._id);
      assert.equal(remainingProjA, null);
    });
  });

  describe('F. Activity and comments', () => {
    it('records activities and comments, rejects whitespace comments, and cascades cleanup on issue deletion', async () => {
      const project = await createTestProject();
      const issueRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Audit timeline persistence',
          project: project._id,
          status: 'todo',
          priority: 'medium',
        })
        .expect(201);
      const issueId = issueRes.body.data._id;

      // Update fields to generate server activity entries
      await request(app)
        .put(`/api/issues/${issueId}`)
        .send({ status: 'in-progress', priority: 'high', assignee: 'Vyshnavi' })
        .expect(200);

      // Reject whitespace-only comment
      const emptyCommentRes = await request(app)
        .post(`/api/issues/${issueId}/comments`)
        .send({ message: '    ' })
        .expect(400);
      assert.equal(emptyCommentRes.body.success, false);
      assert.match(emptyCommentRes.body.message, /Comment message must be at least 1 characters/i);

      // Valid comment creation ignores spoofed type/changes
      const commentRes = await request(app)
        .post(`/api/issues/${issueId}/comments`)
        .send({
          author: 'QA Engineer',
          message: 'Verified reproduction steps in staging.',
          type: 'status_change',
          changes: [{ field: 'status', from: 'todo', to: 'done' }],
        })
        .expect(201);
      assert.equal(commentRes.body.data.type, 'comment');
      assert.deepEqual(commentRes.body.data.changes, []);

      // Retrieve activity timeline: created + 3 update entries + 1 comment = 5
      const timelineRes = await request(app)
        .get(`/api/issues/${issueId}/activity`)
        .expect(200);
      assert.equal(timelineRes.body.count, 5);
      const types = timelineRes.body.data.map((entry) => entry.type);
      assert.ok(types.includes('created'));
      assert.ok(types.includes('status_change'));
      assert.ok(types.includes('priority_change'));
      assert.ok(types.includes('assignee_change'));
      assert.ok(types.includes('comment'));

      // Deleting the issue cleans up all related IssueActivity documents
      await request(app).delete(`/api/issues/${issueId}`).expect(200);
      const leftoverActivities = await IssueActivity.countDocuments({ issue: issueId });
      assert.equal(leftoverActivities, 0);
    });
  });
});
