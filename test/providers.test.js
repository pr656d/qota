import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAntigravityKeychainCredentials, parseAntigravityUsage, parseClaudeUsage, parseCodexUsage } from '../src/providers.js';

test('parseClaudeUsage normalizes subscription windows', () => {
  const windows = parseClaudeUsage({
    five_hour: { utilization: 32.5, resets_at: '2026-07-22T18:00:00Z' },
    seven_day: { utilization: 76, resets_at: '2026-07-28T00:00:00Z' },
  });
  assert.deepEqual(windows, [
    { key: 'five_hour', label: '5 hour', percentUsed: 32.5, remainingPercent: 67.5, resetsAt: '2026-07-22T18:00:00.000Z', limit: undefined, used: undefined },
    { key: 'seven_day', label: '7 day', percentUsed: 76, remainingPercent: 24, resetsAt: '2026-07-28T00:00:00.000Z', limit: undefined, used: undefined },
  ]);
});

test('parseCodexUsage accepts wham rate-limit payload', () => {
  const windows = parseCodexUsage({
    rate_limit: {
      primary_window: { used_percent: 12, reset_at: 1_784_800_800 },
      secondary_window: { used_percent: 40, reset_at: '2026-07-29T00:00:00Z' },
    },
  });
  assert.equal(windows[0].percentUsed, 12);
  assert.equal(windows[0].remainingPercent, 88);
  assert.equal(windows[1].resetsAt, '2026-07-29T00:00:00.000Z');
});

test('parseAntigravityUsage normalizes grouped remaining-fraction buckets', () => {
  const windows = parseAntigravityUsage({
    response: {
      groups: [{
        displayName: 'Models',
        buckets: [{ bucketId: 'weekly', displayName: 'weekly', remainingFraction: 0.7, resetTime: '2026-07-29T00:00:00Z' }],
      }],
    },
  });
  assert.equal(windows.length, 1);
  assert.equal(windows[0].key, 'weekly');
  assert.equal(windows[0].label, 'Models weekly');
  assert.equal(windows[0].percentUsed, 30.000000000000004);
  assert.equal(windows[0].remainingPercent, 70);
  assert.equal(windows[0].resetsAt, '2026-07-29T00:00:00.000Z');
});

test('parseAntigravityUsage normalizes direct quota buckets', () => {
  const windows = parseAntigravityUsage({
    buckets: [{ modelId: 'model-x', remainingFraction: 0.7, resetTime: '2026-07-29T00:00:00Z' }],
  });
  assert.equal(windows[0].key, 'model-x:0');
  assert.equal(windows[0].label, 'model-x');
  assert.equal(windows[0].remainingPercent, 70);
});

test('parse Antigravity Keychain base64 wrapper', () => {
  const raw = `go-keyring-base64:${Buffer.from(JSON.stringify({ token: { access_token: 'test-token' } })).toString('base64')}`;
  assert.deepEqual(parseAntigravityKeychainCredentials(raw), { token: { access_token: 'test-token' } });
});
