const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const Issue = require('../models/Issue');

const TRIAGE_SERVICE_PATH = require.resolve('../services/triageService');
const ORIGINAL_ENV_THRESHOLD = process.env.DUPLICATE_SIMILARITY_THRESHOLD;
const ORIGINAL_ISSUE_FIND = Issue.find;

function loadTriageServiceWithEnv(envValue) {
  if (envValue === undefined) {
    delete process.env.DUPLICATE_SIMILARITY_THRESHOLD;
  } else {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = envValue;
  }
  delete require.cache[TRIAGE_SERVICE_PATH];
  return require(TRIAGE_SERVICE_PATH);
}

function stubIssueFind(candidates, recorder = null) {
  Issue.find = (filter) => {
    if (recorder) {
      recorder.filter = filter;
    }
    return {
      select(fields) {
        if (recorder) recorder.select = fields;
        return this;
      },
      sort(sortObj) {
        if (recorder) recorder.sort = sortObj;
        return this;
      },
      limit(limitVal) {
        if (recorder) recorder.limit = limitVal;
        return this;
      },
      async lean() {
        return candidates;
      },
    };
  };
}

afterEach(() => {
  Issue.find = ORIGINAL_ISSUE_FIND;
  if (ORIGINAL_ENV_THRESHOLD === undefined) {
    delete process.env.DUPLICATE_SIMILARITY_THRESHOLD;
  } else {
    process.env.DUPLICATE_SIMILARITY_THRESHOLD = ORIGINAL_ENV_THRESHOLD;
  }
  delete require.cache[TRIAGE_SERVICE_PATH];
});

describe('triageService — similarity threshold configuration', () => {
  it('defaults DUPLICATE_SIMILARITY_THRESHOLD to 0.2 when unset', () => {
    const service = loadTriageServiceWithEnv(undefined);
    assert.equal(service.SIMILARITY_THRESHOLD, 0.2);
    assert.equal(service.DUPLICATE_SIMILARITY_THRESHOLD, 0.2);
  });

  it('falls back to 0.2 for invalid environment values', () => {
    const invalidValues = ['', '   ', 'abc', '0', '-0.25', '1.01', 'NaN', 'Infinity'];
    for (const bad of invalidValues) {
      const service = loadTriageServiceWithEnv(bad);
      assert.equal(
        service.DUPLICATE_SIMILARITY_THRESHOLD,
        0.2,
        `Expected fallback to 0.2 for value ${JSON.stringify(bad)}`
      );
    }
  });

  it('accepts custom valid threshold values such as 0.35 and 1', () => {
    const custom = loadTriageServiceWithEnv('0.35');
    assert.equal(custom.DUPLICATE_SIMILARITY_THRESHOLD, 0.35);

    const upperBound = loadTriageServiceWithEnv('1');
    assert.equal(upperBound.DUPLICATE_SIMILARITY_THRESHOLD, 1);
  });
});

describe('triageService — threshold boundary matching (default 0.2)', () => {
  it('enforces below (<0.2), equal (=0.2), and above (>0.2) thresholds for both triage and duplicate detection', async () => {
    const service = loadTriageServiceWithEnv(undefined);

    // Input tokens (3): alpha, bravo, charlie
    const input = {
      title: 'alpha bravo charlie',
      description: '',
    };

    const candidates = [
      // 1 shared (alpha) over union 5 (alpha, bravo, charlie, delta, echo) -> 0.20 (equal to 0.2)
      {
        _id: 'cand-equal',
        issueKey: 'DEV-201',
        title: 'alpha delta echo',
        description: '',
        status: 'todo',
        priority: 'medium',
      },
      // 1 shared (alpha) over union 6 (alpha, bravo, charlie, foxtrot, golf, hotel) -> 0.17 (below 0.2)
      {
        _id: 'cand-below',
        issueKey: 'DEV-202',
        title: 'alpha foxtrot golf hotel',
        description: '',
        status: 'todo',
        priority: 'low',
      },
      // 2 shared (alpha, bravo) over union 4 (alpha, bravo, charlie, india) -> 0.50 (above 0.2)
      {
        _id: 'cand-above',
        issueKey: 'DEV-203',
        title: 'alpha bravo india',
        description: '',
        status: 'in-progress',
        priority: 'high',
      },
    ];

    stubIssueFind(candidates);

    const triageMatches = await service.findSimilarIssues(input);
    const fullTriage = await service.analyzeIssueTriage(input);
    const dupResult = await service.findPossibleDuplicates(input);

    assert.equal(dupResult.threshold, 0.2);
    assert.equal(dupResult.evaluatedCount, 3);

    for (const list of [triageMatches, fullTriage.similarIssues, dupResult.possibleMatches]) {
      const ids = list.map((item) => item._id);
      assert.deepEqual(ids, ['cand-above', 'cand-equal']);
      assert.equal(list[0].similarity, 0.5);
      assert.equal(list[1].similarity, 0.2);
    }
  });
});

describe('triageService — custom threshold 0.35 for both triage and duplicate detection', () => {
  it('excludes 0.33 and includes exact 0.35 and 0.44 across findSimilarIssues, analyzeIssueTriage, and findPossibleDuplicates', async () => {
    const service = loadTriageServiceWithEnv('0.35');

    // 10 input tokens
    const shared7 = 'sig1 sig2 sig3 sig4 sig5 sig6 sig7';
    const input = {
      title: `${shared7} sig8 sig9 sig10`,
      description: '',
    };

    // 7 shared + 10 unique -> union = 20 -> 7/20 = 0.35 (exact boundary)
    const exactTitle = `${shared7} alt1 alt2 alt3 alt4 alt5 alt6 alt7 alt8 alt9 alt10`;
    // 6 shared + 12 unique -> union = 22 -> 6/22 = 0.27 (passes 0.2, fails 0.35)
    // Plus 5/15 = 0.33 case: share 5 of 10 + 5 unique -> union = 15 -> 5/15 = 0.33
    const below35Title = 'sig1 sig2 sig3 sig4 sig5 extra1 extra2 extra3 extra4 extra5';
    // 8 shared + 8 unique -> union = 18 -> 8/18 = 0.44 (above 0.35)
    const above35Title = `${shared7} sig8 ext1 ext2 ext3 ext4 ext5 ext6 ext7 ext8`;

    const candidates = [
      {
        _id: 'cand-below-35',
        issueKey: 'DEV-301',
        title: below35Title,
        description: '',
        status: 'todo',
        priority: 'medium',
      },
      {
        _id: 'cand-exact-35',
        issueKey: 'DEV-302',
        title: exactTitle,
        description: '',
        status: 'todo',
        priority: 'high',
      },
      {
        _id: 'cand-above-35',
        issueKey: 'DEV-303',
        title: above35Title,
        description: '',
        status: 'in-progress',
        priority: 'critical',
      },
    ];

    stubIssueFind(candidates);

    const triageMatches = await service.findSimilarIssues(input);
    const fullTriage = await service.analyzeIssueTriage(input);
    const dupResult = await service.findPossibleDuplicates(input);

    assert.equal(dupResult.threshold, 0.35);

    for (const list of [triageMatches, fullTriage.similarIssues, dupResult.possibleMatches]) {
      assert.deepEqual(
        list.map((m) => m._id),
        ['cand-above-35', 'cand-exact-35']
      );
      assert.equal(list[0].similarity, 0.44);
      assert.equal(list[1].similarity, 0.35);
      assert.equal(
        list.some((m) => m._id === 'cand-below-35'),
        false
      );
    }
  });
});

describe('triageService — scoping, empty inputs, and result shaping', () => {
  it('handles empty/short duplicate queries without querying Issue.find', async () => {
    const service = loadTriageServiceWithEnv(undefined);
    let queried = false;
    Issue.find = () => {
      queried = true;
      throw new Error('Issue.find should not be queried for empty/short input');
    };

    const empty = await service.findPossibleDuplicates({ title: '   ', description: '' });
    assert.equal(empty.evaluatedCount, 0);
    assert.deepEqual(empty.possibleMatches, []);

    const oneChar = await service.findPossibleDuplicates({ title: 'a', description: 'b' });
    assert.equal(oneChar.evaluatedCount, 0);
    assert.deepEqual(oneChar.possibleMatches, []);
    assert.equal(queried, false);
  });

  it('passes project and excludeIssueId filters, caps candidates at 200, truncates previews, and respects limit', async () => {
    const service = loadTriageServiceWithEnv(undefined);
    const longDesc = `Payment gateway fails on checkout ${'detail '.repeat(30)}end`;
    const candidates = [1, 2, 3, 4].map((n) => ({
      _id: `id-${n}`,
      issueKey: `DEV-40${n}`,
      title: `Payment gateway failure case ${n}`,
      description: longDesc,
      status: 'todo',
      priority: 'high',
    }));

    const queryRecord = {};
    stubIssueFind(candidates, queryRecord);

    const res = await service.findPossibleDuplicates({
      title: 'Payment gateway failure case',
      description: '',
      project: 'proj-123',
      excludeIssueId: 'issue-self',
      limit: 2,
    });

    assert.deepEqual(queryRecord.filter, {
      project: 'proj-123',
      _id: { $ne: 'issue-self' },
    });
    assert.equal(queryRecord.limit, 200);
    assert.equal(res.limit, 2);
    assert.equal(res.possibleMatches.length, 2);
    assert.ok(res.possibleMatches[0].descriptionPreview.length <= 140);
    assert.ok(res.possibleMatches[0].descriptionPreview.endsWith('...'));
    assert.equal(res.possibleMatches[0].issueKey, 'DEV-401');
  });
});
