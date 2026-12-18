const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');

// Helper to reload triageService with fresh env
function reloadTriageService() {
  Object.keys(require.cache).forEach(key => {
    if (key.includes('triageService')) {
      delete require.cache[key];
    }
  });
  return require('../services/triageService');
}

function stubIssueFind(candidates) {
  const Issue = require('../models/Issue');
  const originalFind = Issue.find;
  const chainable = {
    select: () => chainable,
    sort: () => chainable,
    limit: () => chainable,
    lean: () => candidates,
  };
  Issue.find = () => chainable;
  return originalFind;
}

describe('triageService threshold consistency', () => {
  const originalEnv = process.env.DUPLICATE_SIMILARITY_THRESHOLD;

  afterEach(() => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = originalEnv;
    Object.keys(require.cache).forEach(key => {
      if (key.includes('triageService')) {
        delete require.cache[key];
      }
    });
  });

  test('default threshold is 0.2 when env var is unset', () => {
    delete process.env.DUPLICATE_SIMILARITY_THRESHOLD;
    const { DUPLICATE_SIMILARITY_THRESHOLD, SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.2);
    assert.strictEqual(SIMILARITY_THRESHOLD, 0.2);
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, SIMILARITY_THRESHOLD);
  });

  test('default threshold is 0.2 when env var is empty string', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.2);
  });

  test('default threshold is 0.2 when env var is invalid (non-numeric)', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = 'abc';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.2);
  });

  test('default threshold is 0.2 when env var is 0', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.2);
  });

  test('default threshold is 0.2 when env var is negative', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '-1';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.2);
  });

  test('default threshold is 0.2 when env var exceeds 1', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '1.5';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.2);
  });

  test('custom threshold 0.35 is used when env var is valid', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0.35';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.35);
  });

  test('custom threshold 0.5 is used when env var is valid', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0.5';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 0.5);
  });

  test('custom threshold 1.0 is used when env var is valid', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '1';
    const { DUPLICATE_SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(DUPLICATE_SIMILARITY_THRESHOLD, 1);
  });

  test('SIMILARITY_THRESHOLD constant remains 0.2 regardless of env', () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0.5';
    const { SIMILARITY_THRESHOLD } = reloadTriageService();
    assert.strictEqual(SIMILARITY_THRESHOLD, 0.2);
  });
});

describe('triageService function threshold usage', () => {
  const originalEnv = process.env.DUPLICATE_SIMILARITY_THRESHOLD;

  afterEach(() => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = originalEnv;
    Object.keys(require.cache).forEach(key => {
      if (key.includes('triageService')) {
        delete require.cache[key];
      }
    });
  });

  test('findSimilarIssues filters by DUPLICATE_SIMILARITY_THRESHOLD', async () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0.35';
    const triageService = reloadTriageService();

    const originalFind = stubIssueFind([
      {
        _id: 'test1',
        issueKey: 'DEV-101',
        title: 'server crash',
        description: 'server crash',
        status: 'open',
        priority: 'critical',
        project: null,
        createdAt: new Date(),
      },
      {
        _id: 'test2',
        issueKey: 'DEV-102',
        title: 'payment gateway',
        description: 'payment gateway',
        status: 'open',
        priority: 'high',
        project: null,
        createdAt: new Date(),
      },
    ]);

    try {
      const matches = await triageService.findSimilarIssues({
        title: 'server crash',
        description: 'server crash',
      });

      assert.strictEqual(matches.length, 1, 'Only high-similarity match should be returned');
      assert.strictEqual(matches[0].title, 'server crash');
      assert.strictEqual(matches[0].similarity, 1);
    } finally {
      const Issue = require('../models/Issue');
      Issue.find = originalFind;
    }
  });

  test('findPossibleDuplicates filters by DUPLICATE_SIMILARITY_THRESHOLD', async () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0.35';
    const triageService = reloadTriageService();

    const originalFind = stubIssueFind([
      {
        _id: 'test1',
        issueKey: 'DEV-101',
        title: 'server crash',
        description: 'server crash',
        status: 'open',
        priority: 'critical',
        project: null,
        createdAt: new Date(),
      },
      {
        _id: 'test2',
        issueKey: 'DEV-102',
        title: 'payment gateway',
        description: 'payment gateway',
        status: 'open',
        priority: 'high',
        project: null,
        createdAt: new Date(),
      },
    ]);

    try {
      const result = await triageService.findPossibleDuplicates({
        title: 'server crash',
        description: 'server crash',
      });

      assert.strictEqual(result.possibleMatches.length, 1);
      assert.strictEqual(result.possibleMatches[0].title, 'server crash');
      assert.strictEqual(result.possibleMatches[0].similarity, 1);
    } finally {
      const Issue = require('../models/Issue');
      Issue.find = originalFind;
    }
  });

  test('both functions filter consistently at 0.35 threshold', async () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0.35';
    const triageService = reloadTriageService();

    const originalFind = stubIssueFind([
      {
        _id: 'test1',
        issueKey: 'DEV-101',
        title: 'server crash',
        description: 'server crash',
        status: 'open',
        priority: 'critical',
        project: null,
        createdAt: new Date(),
      },
      {
        _id: 'test2',
        issueKey: 'DEV-102',
        title: 'payment gateway',
        description: 'payment gateway',
        status: 'open',
        priority: 'high',
        project: null,
        createdAt: new Date(),
      },
    ]);

    try {
      const similarMatches = await triageService.findSimilarIssues({
        title: 'server crash',
        description: 'server crash',
      });
      const dupResult = await triageService.findPossibleDuplicates({
        title: 'server crash',
        description: 'server crash',
      });

      assert.strictEqual(similarMatches.length, 1);
      assert.strictEqual(similarMatches[0].title, 'server crash');
      assert.strictEqual(similarMatches[0].similarity, 1);

      assert.strictEqual(dupResult.possibleMatches.length, 1);
      assert.strictEqual(dupResult.possibleMatches[0].title, 'server crash');
      assert.strictEqual(dupResult.possibleMatches[0].similarity, 1);

      assert.strictEqual(similarMatches[0].similarity, dupResult.possibleMatches[0].similarity);
    } finally {
      const Issue = require('../models/Issue');
      Issue.find = originalFind;
    }
  });

  test('both functions fall back to 0.2 when env var is invalid', async () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = 'invalid';
    const triageService = reloadTriageService();

    const originalFind = stubIssueFind([
      {
        _id: 'test1',
        issueKey: 'DEV-101',
        title: 'server crash',
        description: 'server crash',
        status: 'open',
        priority: 'critical',
        project: null,
        createdAt: new Date(),
      },
      {
        _id: 'test2',
        issueKey: 'DEV-102',
        title: 'server fails',
        description: 'server fails',
        status: 'open',
        priority: 'high',
        project: null,
        createdAt: new Date(),
      },
    ]);

    try {
      const similarMatches = await triageService.findSimilarIssues({
        title: 'server crash',
        description: 'server crash',
      });
      const dupResult = await triageService.findPossibleDuplicates({
        title: 'server crash',
        description: 'server crash',
      });

      assert.strictEqual(similarMatches.length, 2, 'Both matches should pass 0.2 threshold');
      assert.strictEqual(dupResult.possibleMatches.length, 2);
      assert.strictEqual(similarMatches[0].similarity, 1);
      assert.strictEqual(similarMatches[1].similarity, 0.33);
      assert.strictEqual(dupResult.possibleMatches[0].similarity, 1);
      assert.strictEqual(dupResult.possibleMatches[1].similarity, 0.33);
    } finally {
      const Issue = require('../models/Issue');
      Issue.find = originalFind;
    }
  });
});

describe('triageService analyzeIssueTriage integration', () => {
  const originalEnv = process.env.DUPLICATE_SIMILARITY_THRESHOLD;

  afterEach(() => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = originalEnv;
    Object.keys(require.cache).forEach(key => {
      if (key.includes('triageService')) {
        delete require.cache[key];
      }
    });
  });

  test('analyzeIssueTriage uses DUPLICATE_SIMILARITY_THRESHOLD for similarIssues', async () => {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = '0.35';
    const triageService = reloadTriageService();

    const originalFind = stubIssueFind([
      {
        _id: 'test1',
        issueKey: 'DEV-101',
        title: 'server crash',
        description: 'server crash',
        status: 'open',
        priority: 'critical',
        project: null,
        createdAt: new Date(),
      },
      {
        _id: 'test2',
        issueKey: 'DEV-102',
        title: 'payment gateway',
        description: 'payment gateway',
        status: 'open',
        priority: 'high',
        project: null,
        createdAt: new Date(),
      },
    ]);

    try {
      const result = await triageService.analyzeIssueTriage({
        title: 'server crash',
        description: 'server crash',
      });

      assert.strictEqual(result.similarIssues.length, 1, 'Only high-similarity match should be returned at 0.35 threshold');
      assert.strictEqual(result.similarIssues[0].title, 'server crash');
      assert.strictEqual(result.similarIssues[0].similarity, 1);
    } finally {
      const Issue = require('../models/Issue');
      Issue.find = originalFind;
    }
  });
});