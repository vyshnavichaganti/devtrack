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

  describe('G. SLA calculations and native SLA filtering', () => {
    it('computes priority policy SLAs, supports custom dueDate overrides, and filters by slaStatus', async () => {
      const projA = await createTestProject({ name: 'SLA Project A' });
      const projB = await createTestProject({ name: 'SLA Project B' });
      const nowMs = Date.now();

      // Verify policy target hours across all four priority levels
      const expectedHours = [
        ['critical', 24],
        ['high', 48],
        ['medium', 120],
        ['low', 240],
      ];
      for (const [priority, hours] of expectedHours) {
        const res = await request(app)
          .post('/api/issues')
          .send({ title: `${priority} SLA check`, project: projA._id, priority })
          .expect(201);
        assert.equal(res.body.data.sla.targetHours, hours);
        assert.equal(res.body.data.sla.isCustomDueDate, false);
        assert.equal(res.body.data.sla.status, 'on-track');
      }

      // Custom dueDate override and clearing back to policy SLA
      const customRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Custom deadline task',
          project: projB._id,
          priority: 'high',
          dueDate: new Date(nowMs + 2 * 60 * 60 * 1000).toISOString(),
        })
        .expect(201);
      assert.equal(customRes.body.data.sla.isCustomDueDate, true);
      assert.equal(customRes.body.data.sla.status, 'at-risk');

      const clearedDueRes = await request(app)
        .put(`/api/issues/${customRes.body.data._id}`)
        .send({ dueDate: '' })
        .expect(200);
      assert.equal(clearedDueRes.body.data.sla.isCustomDueDate, false);
      assert.equal(clearedDueRes.body.data.sla.status, 'on-track');

      // Seed distinct SLA states for native MongoDB $expr filtering
      const atRiskRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Open at-risk issue',
          project: projA._id,
          priority: 'high',
          dueDate: new Date(nowMs + 2 * 60 * 60 * 1000).toISOString(),
        })
        .expect(201);

      const breachedOpenRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Open breached issue',
          project: projA._id,
          priority: 'critical',
          dueDate: new Date(nowMs - 2 * 60 * 60 * 1000).toISOString(),
        })
        .expect(201);

      const metDoneRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Completed met SLA issue',
          project: projA._id,
          priority: 'medium',
          status: 'done',
          dueDate: new Date(nowMs + 8 * 60 * 60 * 1000).toISOString(),
        })
        .expect(201);
      assert.equal(metDoneRes.body.data.sla.status, 'met');

      const breachedDoneRes = await request(app)
        .post('/api/issues')
        .send({
          title: 'Completed late breached SLA issue',
          project: projB._id,
          priority: 'medium',
          status: 'done',
          dueDate: new Date(nowMs - 3 * 60 * 60 * 1000).toISOString(),
        })
        .expect(201);
      assert.equal(breachedDoneRes.body.data.sla.status, 'breached');

      const onTrackList = await request(app).get('/api/issues?slaStatus=on-track&limit=20').expect(200);
      assert.equal(onTrackList.body.pagination.total, 5);
      assert.ok(onTrackList.body.data.every((item) => item.sla.status === 'on-track'));

      const atRiskList = await request(app).get('/api/issues?slaStatus=at-risk').expect(200);
      assert.equal(atRiskList.body.pagination.total, 1);
      assert.equal(atRiskList.body.data[0]._id, atRiskRes.body.data._id);

      const breachedList = await request(app).get('/api/issues?slaStatus=breached').expect(200);
      assert.equal(breachedList.body.pagination.total, 2);
      const breachedIds = breachedList.body.data.map((i) => i._id).sort();
      assert.deepEqual(
        breachedIds,
        [breachedOpenRes.body.data._id, breachedDoneRes.body.data._id].sort()
      );

      const projABreached = await request(app)
        .get(`/api/issues?project=${projA._id}&slaStatus=breached`)
        .expect(200);
      assert.equal(projABreached.body.pagination.total, 1);
      assert.equal(projABreached.body.data[0]._id, breachedOpenRes.body.data._id);

      const metList = await request(app).get('/api/issues?slaStatus=met').expect(200);
      assert.equal(metList.body.pagination.total, 1);
      assert.equal(metList.body.data[0]._id, metDoneRes.body.data._id);

      const badSlaQuery = await request(app).get('/api/issues?slaStatus=invalid').expect(400);
      assert.equal(badSlaQuery.body.success, false);
      assert.match(badSlaQuery.body.message, /SLA status filter/i);
    });
  });

  describe('H. Sprint lifecycle, transitions, and deletion rules', () => {
    it('enforces sprint transitions, single active sprint rule, progress calculation, and deletion conflicts', async () => {
      const projA = await createTestProject({ name: 'Sprint Alpha' });
      const projB = await createTestProject({ name: 'Sprint Beta' });

      // Invalid date range rejected
      const badDates = await request(app)
        .post('/api/sprints')
        .send({
          name: 'Reversed Dates Sprint',
          project: projA._id,
          startDate: '2026-12-15T00:00:00.000Z',
          endDate: '2026-12-01T00:00:00.000Z',
        })
        .expect(400);
      assert.equal(badDates.body.success, false);
      assert.match(badDates.body.message, /End date must be after start date/i);

      // Planned -> Active transition
      const sprint1Res = await request(app)
        .post('/api/sprints')
        .send({
          name: 'Sprint 1',
          goal: 'Verify lifecycle',
          project: projA._id,
          status: 'planned',
          startDate: '2026-12-01T00:00:00.000Z',
          endDate: '2026-12-14T23:59:59.000Z',
        })
        .expect(201);
      const sprint1Id = sprint1Res.body.data._id;

      await request(app)
        .put(`/api/sprints/${sprint1Id}`)
        .send({ status: 'active' })
        .expect(200);

      // Second active sprint in the same project rejected with 409
      const secondSprintPost = await request(app)
        .post('/api/sprints')
        .send({
          name: 'Competing Active Sprint',
          project: projA._id,
          status: 'active',
          startDate: '2026-12-15T00:00:00.000Z',
          endDate: '2026-12-28T23:59:59.000Z',
        })
        .expect(409);
      assert.equal(secondSprintPost.body.success, false);
      assert.match(secondSprintPost.body.message, /already has an active sprint/i);

      const plannedSprint2 = await request(app)
        .post('/api/sprints')
        .send({
          name: 'Sprint 2 Planned',
          project: projA._id,
          status: 'planned',
          startDate: '2026-12-15T00:00:00.000Z',
          endDate: '2026-12-28T23:59:59.000Z',
        })
        .expect(201);

      const activateCompetingRes = await request(app)
        .put(`/api/sprints/${plannedSprint2.body.data._id}`)
        .send({ status: 'active' })
        .expect(409);
      assert.equal(activateCompetingRes.body.success, false);
      assert.match(activateCompetingRes.body.message, /already has an active sprint/i);

      // Assign done (5 pts) + todo (3 pts) issues and verify live progress
      const doneIssue = await request(app)
        .post('/api/issues')
        .send({
          title: 'Done sprint story',
          project: projA._id,
          sprint: sprint1Id,
          status: 'done',
          storyPoints: 5,
        })
        .expect(201);

      const todoIssue = await request(app)
        .post('/api/issues')
        .send({
          title: 'Open sprint story',
          project: projA._id,
          sprint: sprint1Id,
          status: 'todo',
          storyPoints: 3,
        })
        .expect(201);

      const sprintDetail = await request(app).get(`/api/sprints/${sprint1Id}`).expect(200);
      assert.deepEqual(sprintDetail.body.data.progress, {
        totalIssues: 2,
        completedIssues: 1,
        remainingIssues: 1,
        totalStoryPoints: 8,
        completedStoryPoints: 5,
        completionPercentage: 50,
      });

      // Moving or deleting sprint while issues are assigned returns 409
      const moveBlocked = await request(app)
        .put(`/api/sprints/${sprint1Id}`)
        .send({ project: projB._id })
        .expect(409);
      assert.equal(moveBlocked.body.success, false);
      assert.match(moveBlocked.body.message, /Cannot move sprint to another project/i);

      const deleteBlocked = await request(app).delete(`/api/sprints/${sprint1Id}`).expect(409);
      assert.equal(deleteBlocked.body.success, false);
      assert.match(deleteBlocked.body.message, /still assigned/i);

      // Complete open issue -> transition sprint to completed -> verify completed cannot reopen
      await request(app)
        .put(`/api/issues/${todoIssue.body.data._id}`)
        .send({ status: 'done' })
        .expect(200);

      await request(app)
        .put(`/api/sprints/${sprint1Id}`)
        .send({ status: 'completed' })
        .expect(200);

      const reopenBlocked = await request(app)
        .put(`/api/sprints/${sprint1Id}`)
        .send({ status: 'active' })
        .expect(400);
      assert.equal(reopenBlocked.body.success, false);
      assert.match(reopenBlocked.body.message, /Invalid sprint status transition/i);

      // Unassigning issues allows deleting Sprint 1 cleanly
      await request(app)
        .put(`/api/issues/${doneIssue.body.data._id}`)
        .send({ sprint: null })
        .expect(200);
      await request(app)
        .put(`/api/issues/${todoIssue.body.data._id}`)
        .send({ sprint: null })
        .expect(200);

      await request(app).delete(`/api/sprints/${sprint1Id}`).expect(200);
      await request(app).get(`/api/sprints/${sprint1Id}`).expect(404);
    });
  });

  describe('I. Analytics, Smart Triage, and Duplicate Detection endpoints', () => {
    it('aggregates live analytics accurately across filters and handles empty DB & invalid queries', async () => {
      // Empty database response
      const emptyAnalytics = await request(app).get('/api/analytics').expect(200);
      assert.equal(emptyAnalytics.body.data.issueStats.totalIssues, 0);
      assert.equal(emptyAnalytics.body.data.resolution.averageHours, null);
      assert.equal(emptyAnalytics.body.data.sla.compliancePercentage, null);
      assert.equal(emptyAnalytics.body.data.sprints.totalSprints, 0);

      const projA = await createTestProject({ name: 'Analytics Alpha' });
      const projB = await createTestProject({ name: 'Analytics Beta' });

      const sprintA = (
        await request(app)
          .post('/api/sprints')
          .send({
            name: 'Alpha Active',
            project: projA._id,
            status: 'active',
            startDate: '2026-12-01T00:00:00.000Z',
            endDate: '2026-12-15T23:59:59.000Z',
          })
          .expect(201)
      ).body.data;

      await request(app)
        .post('/api/issues')
        .send({
          title: 'Done sprint work',
          project: projA._id,
          sprint: sprintA._id,
          status: 'done',
          priority: 'high',
          storyPoints: 8,
          assignee: 'Asha',
        })
        .expect(201);

      await request(app)
        .post('/api/issues')
        .send({
          title: 'Open backlog task',
          project: projA._id,
          status: 'todo',
          priority: 'critical',
        })
        .expect(201);

      await request(app)
        .post('/api/issues')
        .send({
          title: 'Beta project task',
          project: projB._id,
          status: 'in-progress',
          priority: 'low',
          assignee: 'Vikram',
        })
        .expect(201);

      const allRes = await request(app).get('/api/analytics').expect(200);
      assert.deepEqual(allRes.body.data.issueStats, {
        totalIssues: 3,
        openIssues: 2,
        completedIssues: 1,
        byPriority: { low: 1, medium: 0, high: 1, critical: 1 },
        byStatus: { todo: 1, 'in-progress': 1, done: 1 },
      });
      assert.equal(allRes.body.data.resolution.resolvedCount, 1);
      assert.equal(typeof allRes.body.data.resolution.averageHours, 'number');
      assert.equal(allRes.body.data.resolution.trends.length, 1);
      assert.equal(allRes.body.data.resolution.trends[0].created, 3);
      assert.equal(allRes.body.data.resolution.trends[0].completed, 1);
      assert.equal(allRes.body.data.workload.unassignedCount, 1);
      assert.equal(allRes.body.data.workload.assignees.length, 3);
      assert.equal(allRes.body.data.sprints.totalSprints, 1);
      assert.equal(allRes.body.data.sprints.activeSprints, 1);
      assert.equal(allRes.body.data.sprints.totalStoryPoints, 8);
      assert.equal(allRes.body.data.sprints.completedStoryPoints, 8);
      assert.equal(allRes.body.data.sla.met, 1);
      assert.equal(allRes.body.data.sla.compliancePercentage, 100);

      // Project filter
      const projARes = await request(app)
        .get(`/api/analytics?project=${projA._id}`)
        .expect(200);
      assert.equal(projARes.body.data.issueStats.totalIssues, 2);
      assert.equal(projARes.body.data.sprints.totalSprints, 1);

      // Sprint unassigned filter
      const unassignedRes = await request(app)
        .get(`/api/analytics?project=${projA._id}&sprint=unassigned`)
        .expect(200);
      assert.equal(unassignedRes.body.data.issueStats.totalIssues, 1);
      assert.equal(unassignedRes.body.data.sprints.totalSprints, 0);

      // Same-day date range from UTC midnight through YYYY-MM-DD end-of-day
      const todayIso = new Date().toISOString().slice(0, 10);
      const startOfDay = `${todayIso}T00:00:00.000Z`;
      const dateRangeRes = await request(app)
        .get(`/api/analytics?startDate=${startOfDay}&endDate=${todayIso}`)
        .expect(200);
      assert.equal(dateRangeRes.body.data.issueStats.totalIssues, 3);

      // Same-day non-midnight startDate with date-only endDate is valid (23:59:59.999Z)
      await request(app)
        .get('/api/analytics?startDate=2026-12-18T12:00:00.000Z&endDate=2026-12-18')
        .expect(200);

      // Timezone offset crossing UTC midnight (2026-12-18T22:00-05:00 = 2026-12-19T03:00Z > 2026-12-18T23:59:59.999Z)
      const tzCrossRes = await request(app)
        .get(
          `/api/analytics?startDate=${encodeURIComponent('2026-12-18T22:00:00-05:00')}&endDate=2026-12-18`
        )
        .expect(400);
      assert.equal(tzCrossRes.body.success, false);
      assert.match(tzCrossRes.body.message, /End date must be on or after start date/i);

      // Invalid analytics filter params rejected
      const badProject = await request(app).get('/api/analytics?project=invalid').expect(400);
      assert.equal(badProject.body.success, false);
      assert.match(badProject.body.message, /Project filter must be a valid MongoDB ObjectId/i);

      const reversedDates = await request(app)
        .get('/api/analytics?startDate=2026-12-20&endDate=2026-12-01')
        .expect(400);
      assert.equal(reversedDates.body.success, false);
      assert.match(reversedDates.body.message, /End date must be on or after start date/i);
    });

    it('analyzes triage priority and detects duplicate candidates over HTTP', async () => {
      const projA = await createTestProject({ name: 'Triage Alpha' });
      const projB = await createTestProject({ name: 'Triage Beta' });

      const existingAuth = (
        await request(app)
          .post('/api/issues')
          .send({
            title: 'Production payment gateway authentication failure returns HTTP 500',
            description: 'All users fail checkout payment login with 500 internal error.',
            project: projA._id,
            priority: 'critical',
          })
          .expect(201)
      ).body.data;

      await request(app)
        .post('/api/issues')
        .send({
          title: 'Production payment gateway timeout in beta region',
          description: 'Unrelated project payment gateway incident.',
          project: projB._id,
          priority: 'high',
        })
        .expect(201);

      const criticalTriage = await request(app)
        .post('/api/triage/analyze')
        .send({
          title: 'Production payment gateway outage and authentication bypass',
          description:
            'All users affected during production outage. Security token leak causes 500 internal failure and no workaround exists.',
          project: projA._id,
        })
        .expect(200);
      assert.equal(criticalTriage.body.data.recommendation.priority, 'critical');
      assert.ok(criticalTriage.body.data.recommendation.confidence >= 0.7);
      assert.ok(criticalTriage.body.data.recommendation.reasons.length >= 2);
      assert.equal(criticalTriage.body.data.similarIssues.length, 1);
      assert.equal(criticalTriage.body.data.similarIssues[0].issueKey, existingAuth.issueKey);

      // excludeIssueId prevents matching itself
      const selfExcludedTriage = await request(app)
        .post('/api/triage/analyze')
        .send({
          title: existingAuth.title,
          description: existingAuth.description,
          project: projA._id,
          excludeIssueId: existingAuth._id,
        })
        .expect(200);
      assert.equal(selfExcludedTriage.body.data.similarIssues.length, 0);

      // Low-severity cosmetic copy check
      const lowTriage = await request(app)
        .post('/api/triage/analyze')
        .send({
          title: 'Minor typo cosmetic alignment in docs readme',
          description: 'Spacing whitespace nitpick.',
        })
        .expect(200);
      assert.equal(lowTriage.body.data.recommendation.priority, 'low');
      assert.ok(lowTriage.body.data.recommendation.missingFactors.length > 0);

      // Duplicate check endpoint
      const dupRes = await request(app)
        .post('/api/issues/duplicates')
        .send({
          title: 'Production payment gateway authentication failure HTTP 500',
          description: 'Checkout payment login failure 500.',
          project: projA._id,
        })
        .expect(200);
      assert.equal(dupRes.body.data.method, 'rule-based-jaccard');
      assert.equal(dupRes.body.data.possibleMatches.length, 1);
      assert.equal(dupRes.body.data.possibleMatches[0].issueKey, existingAuth.issueKey);

      const shortDupRes = await request(app)
        .post('/api/issues/duplicates')
        .send({ title: 'a', description: '' })
        .expect(200);
      assert.deepEqual(shortDupRes.body.data.possibleMatches, []);

      // Invalid payloads & missing projects
      await request(app).post('/api/triage/analyze').send({ title: 'x' }).expect(400);
      await request(app).post('/api/issues/duplicates').send({}).expect(400);
      await request(app)
        .post('/api/triage/analyze')
        .send({
          title: 'Valid title for missing project',
          project: new mongoose.Types.ObjectId().toString(),
        })
        .expect(404);
      await request(app)
        .post('/api/issues/duplicates')
        .send({
          title: 'Valid title',
          project: new mongoose.Types.ObjectId().toString(),
        })
        .expect(404);
    });
  });

  describe('J. Health, security headers, CORS, link update, and comment deletion', () => {
    it('verifies health/readiness, security headers, CORS allowlist, link editing, and comment removal', async () => {
      const healthRes = await request(app).get('/api/health').expect(200);
      assert.equal(healthRes.body.success, true);
      assert.equal(healthRes.body.database, 'connected');
      assert.equal(healthRes.body.environment, 'test');
      assert.equal(healthRes.headers['x-content-type-options'], 'nosniff');
      assert.equal(healthRes.headers['x-frame-options'], 'DENY');
      assert.equal(healthRes.headers['referrer-policy'], 'no-referrer');
      assert.equal(healthRes.headers['x-powered-by'], undefined);

      const readyRes = await request(app).get('/api/health/ready').expect(200);
      assert.equal(readyRes.body.success, true);
      assert.equal(readyRes.body.database, 'connected');

      // CORS allows configured localhost origin and blocks untrusted origins
      const allowedCors = await request(app)
        .get('/api/projects')
        .set('Origin', 'http://localhost:5173')
        .expect(200);
      assert.equal(allowedCors.headers['access-control-allow-origin'], 'http://localhost:5173');

      const blockedCors = await request(app)
        .get('/api/projects')
        .set('Origin', 'https://malicious.example.com')
        .expect(403);
      assert.equal(blockedCors.body.success, false);
      assert.match(blockedCors.body.message, /CORS/i);

      // Commit link creation + link update + comment deletion
      const proj = await createTestProject({ name: 'Links & Comments' });
      const issue = (
        await request(app)
          .post('/api/issues')
          .send({ title: 'Exercise link updates and comment deletion', project: proj._id })
          .expect(201)
      ).body.data;

      const commitRes = await request(app)
        .post(`/api/issues/${issue._id}/links`)
        .send({
          type: 'commit',
          url: 'https://github.com/vyshnavichaganti/devtrack/commit/abcdef1234567890',
          title: 'Fix edge case',
        })
        .expect(201);
      assert.equal(commitRes.body.data.reference, 'abcdef1');

      const updatedLink = await request(app)
        .put(`/api/issues/${issue._id}/links/${commitRes.body.data._id}`)
        .send({ title: 'Fix edge case (verified)', status: 'merged' })
        .expect(200);
      assert.equal(updatedLink.body.data.title, 'Fix edge case (verified)');
      assert.equal(updatedLink.body.data.status, 'merged');

      const comment = (
        await request(app)
          .post(`/api/issues/${issue._id}/comments`)
          .send({ author: 'Reviewer', message: 'Temporary investigation note.' })
          .expect(201)
      ).body.data;

      await request(app)
        .delete(`/api/issues/${issue._id}/comments/${comment._id}`)
        .expect(200);
      await request(app)
        .delete(`/api/issues/${issue._id}/comments/${comment._id}`)
        .expect(404);
    });
  });
});
