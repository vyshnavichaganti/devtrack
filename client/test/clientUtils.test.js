import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  formatDate,
  formatDateTime,
  toDateInputValue,
  toDateTimeLocalValue,
  formatSlaCountdown,
} from '../src/utils/dateFormat.js';
import { SLA_POLICY_HOURS, ISSUE_PRIORITIES, ISSUE_STATUSES } from '../src/constants/issueOptions.js';
import { apiRequest } from '../src/api/apiClient.js';

const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

describe('client dateFormat & SLA countdown helpers', () => {
  it('handles valid, missing, and invalid dates safely', () => {
    assert.equal(formatDate(null), '—');
    assert.equal(formatDate('not-a-date'), '—');
    assert.equal(formatDateTime(''), '—');
    assert.equal(formatDateTime('invalid'), '—');

    assert.equal(toDateInputValue('2026-12-18T10:30:00.000Z'), '2026-12-18');
    assert.equal(toDateInputValue('bad-date'), '');
    assert.equal(toDateTimeLocalValue('bad-date'), '');
    assert.match(toDateTimeLocalValue('2026-12-18T10:30:00.000Z'), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it('formats SLA countdown strings accurately for met, breached, and active states', () => {
    assert.equal(formatSlaCountdown(null), '');
    assert.equal(formatSlaCountdown({ status: 'met', resolutionHours: 3.5 }), 'Met (3.5h)');
    assert.equal(formatSlaCountdown({ status: 'met', resolutionHours: null }), 'Met');

    assert.equal(
      formatSlaCountdown({ status: 'on-track', remainingMs: 72 * 3600 * 1000 }),
      '3d left'
    );
    assert.equal(
      formatSlaCountdown({ status: 'at-risk', remainingMs: 5 * 3600 * 1000 }),
      '5h left'
    );
    assert.equal(
      formatSlaCountdown({ status: 'on-track', remainingMs: 12 * 60 * 1000 }),
      '12m left'
    );
    assert.equal(
      formatSlaCountdown({ status: 'breached', remainingMs: -4 * 3600 * 1000 }),
      '4h overdue'
    );
  });

  it('keeps frontend SLA and option constants aligned with backend policies', () => {
    assert.deepEqual(SLA_POLICY_HOURS, {
      critical: 24,
      high: 48,
      medium: 120,
      low: 240,
    });
    assert.deepEqual(
      ISSUE_STATUSES.map((s) => s.value),
      ['todo', 'in-progress', 'done']
    );
    assert.deepEqual(
      ISSUE_PRIORITIES.map((p) => p.value),
      ['low', 'medium', 'high', 'critical']
    );
  });
});

describe('client apiRequest wrapper', () => {
  it('returns parsed JSON on success and forwards headers cleanly', async () => {
    let capturedUrl = '';
    let capturedOptions = null;

    globalThis.fetch = async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        status: 200,
        async json() {
          return { success: true, data: { id: 1 } };
        },
      };
    };

    const result = await apiRequest('/api/health', {
      method: 'GET',
      headers: { 'X-Client-Check': '1' },
    });

    assert.equal(capturedUrl, '/api/health');
    assert.equal(capturedOptions.headers['Content-Type'], 'application/json');
    assert.equal(capturedOptions.headers['X-Client-Check'], '1');
    assert.deepEqual(result, { success: true, data: { id: 1 } });
  });

  it('formats array validation errors, message fallbacks, and network errors accurately', async () => {
    globalThis.fetch = async () => ({
      ok: false,
      status: 400,
      async json() {
        return {
          success: false,
          message: 'Primary error',
          errors: ['Field A invalid', 'Field B required'],
        };
      },
    });

    await assert.rejects(
      () => apiRequest('/api/issues'),
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.message, 'Field A invalid. Field B required');
        assert.deepEqual(err.details, ['Field A invalid', 'Field B required']);
        return true;
      }
    );

    globalThis.fetch = async () => {
      throw new Error('ECONNREFUSED');
    };

    await assert.rejects(
      () => apiRequest('/api/projects'),
      /Unable to reach the DevTrack API server/i
    );
  });
});
