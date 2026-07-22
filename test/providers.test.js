import assert from 'node:assert/strict';
import test from 'node:test';
import { parseClaudeUsage, parseCodexUsage } from '../src/providers.js';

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
