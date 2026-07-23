import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCpaAccounts, parseAntigravityUsage, parseCodexUsage } from '../src/providers.js';

test('normalizeCpaAccounts preserves CPA auth identity without credentials', () => {
  const accounts = normalizeCpaAccounts({ files: [{ auth_index: 'a1', provider: 'antigravity', email: 'person@example.test' }] });
  assert.deepEqual(accounts.map(({ id, label, provider, authIndex }) => ({ id, label, provider, authIndex })), [
    { id: 'a1', label: 'person@example.test', provider: 'antigravity', authIndex: 'a1' },
  ]);
});

test('parseCodexUsage accepts WHAM 5-hour and weekly windows', () => {
  const windows = parseCodexUsage({
    rate_limit: {
      primary_window: { used_percent: 12, reset_at: 1_784_800_800 },
      secondary_window: { used_percent: 40, reset_at: '2026-07-29T00:00:00Z' },
    },
  });
  assert.equal(windows[0].key, '5h');
  assert.equal(windows[0].percentUsed, 12);
  assert.equal(windows[1].key, '7d');
  assert.equal(windows[1].remainingPercent, 60);
});

test('parseAntigravityUsage uses returned dynamic models, effort, and pools', () => {
  const windows = parseAntigravityUsage({
    models: {
      'gemini-3.6-flash-low': { displayName: 'Gemini 3.6 Flash', quotaInfo: { remainingFraction: 0.9, resetTime: '2026-07-29T00:00:00Z' } },
      'gemini-3.5-flash-medium': { displayName: 'Gemini 3.5 Flash (Medium)', quotaInfo: { remainingFraction: 0.8 } },
      'claude-opus-4-6-thinking': { displayName: 'Claude Opus 4.6 (Thinking)', quotaInfo: { remainingFraction: 0.3 } },
    },
  });
  assert.deepEqual(windows.map(({ key, label, group, effort, percentUsed }) => ({ key, label, group, effort, percentUsed })), [
    { key: 'claude-opus-4-6-thinking', label: 'Claude Opus 4.6 (Thinking)', group: 'Claude/GPT', effort: undefined, percentUsed: 70 },
    { key: 'gemini-3.5-flash-medium', label: 'Gemini 3.5 Flash (Medium)', group: 'Gemini', effort: 'medium', percentUsed: 20 },
    { key: 'gemini-3.6-flash-low', label: 'Gemini 3.6 Flash (Low)', group: 'Gemini', effort: 'low', percentUsed: 10 },
  ]);
  assert.equal(windows.some((item) => item.key.includes('2.5')), false);
});

test('parseAntigravityUsage keeps current Gemini series from dynamic CPA catalog', () => {
  const windows = parseAntigravityUsage({ models: {
    'gemini-3.6-flash-tiered': { quotaInfo: { remainingFraction: 0.8 } },
    'gemini-3.5-flash-low': { quotaInfo: { remainingFraction: 0.7 } },
    'gemini-3.1-pro-low': { quotaInfo: { remainingFraction: 0.6 } },
    'gemini-2.5-flash': { quotaInfo: { remainingFraction: 1 } },
  } }, [
    { id: 'gemini-3.6-flash-high', display_name: 'Gemini 3.6 Flash', thinking: { levels: ['low', 'medium', 'high'] } },
    { id: 'gemini-3.5-flash-low', display_name: 'Gemini 3.5 Flash (Medium)', thinking: { levels: ['low', 'medium', 'high'] } },
    { id: 'gemini-3.1-pro-low', display_name: 'Gemini 3.1 Pro (Low)', thinking: { levels: ['low', 'medium', 'high'] } },
    { id: 'gemini-2.5-flash', display_name: 'Gemini 2.5 Flash', thinking: { levels: ['low', 'medium', 'high'] } },
  ]);
  assert.deepEqual(windows.map(({ label, efforts, remainingPercent }) => ({ label, efforts, remainingPercent })), [
    { label: 'Gemini 3.1 Pro', efforts: ['low', 'medium', 'high'], remainingPercent: 60 },
    { label: 'Gemini 3.5 Flash', efforts: ['low', 'medium', 'high'], remainingPercent: 70 },
    { label: 'Gemini 3.6 Flash', efforts: ['low', 'medium', 'high'], remainingPercent: 80 },
  ]);
});
