const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { securityHeaders, createRateLimiter } = require('../middleware/securityMiddleware');

function createMockRes() {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('securityMiddleware — baseline security headers and rate limiting', () => {
  it('sets expected baseline security headers on responses', () => {
    const res = createMockRes();
    let nextCalled = false;

    securityHeaders({}, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
    assert.equal(res.headers['X-Frame-Options'], 'DENY');
    assert.equal(res.headers['Referrer-Policy'], 'no-referrer');
    assert.equal(res.headers['X-XSS-Protection'], '0');
    assert.equal(res.headers['Cross-Origin-Resource-Policy'], 'cross-origin');
    assert.equal(
      res.headers['Permissions-Policy'],
      'camera=(), microphone=(), geolocation=()'
    );
  });

  it('enforces max request limit with 429 JSON response and RateLimit headers while respecting skip()', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 2,
      message: 'Custom rate limit reached',
      skip: (req) => req.path === '/health',
    });

    // Skipped health request does not increment counter
    const skipRes = createMockRes();
    let skipNext = false;
    limiter({ path: '/health', ip: '10.0.0.1' }, skipRes, () => {
      skipNext = true;
    });
    assert.equal(skipNext, true);
    assert.equal(skipRes.headers['RateLimit-Limit'], undefined);

    // 1st allowed request
    const res1 = createMockRes();
    let next1 = false;
    limiter({ path: '/issues', ip: '10.0.0.1' }, res1, () => {
      next1 = true;
    });
    assert.equal(next1, true);
    assert.equal(res1.headers['RateLimit-Limit'], '2');
    assert.equal(res1.headers['RateLimit-Remaining'], '1');

    // 2nd allowed request
    const res2 = createMockRes();
    let next2 = false;
    limiter({ path: '/issues', ip: '10.0.0.1' }, res2, () => {
      next2 = true;
    });
    assert.equal(next2, true);
    assert.equal(res2.headers['RateLimit-Remaining'], '0');

    // 3rd request blocked with 429
    const res3 = createMockRes();
    let next3 = false;
    limiter({ path: '/issues', ip: '10.0.0.1' }, res3, () => {
      next3 = true;
    });
    assert.equal(next3, false);
    assert.equal(res3.statusCode, 429);
    assert.deepEqual(res3.body, {
      success: false,
      message: 'Custom rate limit reached',
    });
  });
});
