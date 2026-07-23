import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadAccounts } from '../src/config.js';
import { collectUsage, printHuman, runCli } from '../src/index.js';

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'quota-pulse-'));
  const credentials = join(directory, 'claude.json');
  const config = join(directory, 'accounts.json');
  await writeFile(credentials, JSON.stringify({ claudeAiOauth: { accessToken: 'test-token' } }));
  await writeFile(config, JSON.stringify({ accounts: [{ id: 'main', label: 'Main', provider: 'claude', credentialsPath: credentials, endpoint: 'https://example.test/usage' }] }));
  return { config };
}

function fetchUsage() {
  return async (url, init) => {
    assert.equal(url, 'https://example.test/usage');
    assert.equal(init.headers.authorization, 'Bearer test-token');
    return new Response(JSON.stringify({ five_hour: { utilization: 10, resets_at: '2026-07-22T18:00:00Z' } }), { status: 200 });
  };
}

test('collectUsage reads credentials without provider CLI', async () => {
  const { config } = await fixture();
  const report = await collectUsage({ config, fetchImpl: fetchUsage(), timeoutMs: 100 });
  assert.equal(report.accounts.length, 1);
  assert.equal(report.accounts[0].accountLabel, 'Main');
  assert.equal(report.accounts[0].windows[0].percentUsed, 10);
  assert.equal('raw' in report.accounts[0], false);
});

test('poll --once atomically writes stable JSON schema', async () => {
  const { config } = await fixture();
  const chunks = [];
  let written;
  await runCli(['poll', '--once', '--json', '--config', config, '--output', '/virtual/usage.json'], {
    fetchImpl: fetchUsage(),
    output: { write: (value) => chunks.push(value) },
    writeJson: async (path, value) => { written = { path, value }; },
  });
  assert.equal(written.path, '/virtual/usage.json');
  assert.equal(written.value.version, 1);
  assert.equal(JSON.parse(chunks[0]).accounts[0].accountId, 'main');
});

test('collectUsage isolates bad credentials, network errors, and malformed provider responses', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'quota-pulse-isolation-'));
  const goodCredentials = join(directory, 'good.json');
  const badCredentials = join(directory, 'bad.json');
  const config = join(directory, 'accounts.json');
  await writeFile(goodCredentials, JSON.stringify({ claudeAiOauth: { accessToken: 'test-token' } }));
  await writeFile(badCredentials, '{not-json');
  await writeFile(config, JSON.stringify({ accounts: [
    { id: 'good', provider: 'claude', credentialsPath: goodCredentials, endpoint: 'https://example.test/good' },
    { id: 'bad-credentials', provider: 'claude', credentialsPath: badCredentials, endpoint: 'https://example.test/bad-credentials' },
    { id: 'network', provider: 'claude', credentialsPath: goodCredentials, endpoint: 'https://example.test/network' },
    { id: 'malformed', provider: 'claude', credentialsPath: goodCredentials, endpoint: 'https://example.test/malformed' },
  ] }));
  const fetchImpl = async (url) => {
    if (url.endsWith('/good')) return new Response(JSON.stringify({ five_hour: { utilization: 5 } }));
    if (url.endsWith('/network')) throw new Error('socket closed');
    if (url.endsWith('/malformed')) return new Response(JSON.stringify({ unexpected: true }));
    throw new Error(`unexpected URL ${url}`);
  };

  const report = await collectUsage({ config, fetchImpl, timeoutMs: 100 });
  assert.deepEqual(report.accounts.map((account) => account.accountId), ['good']);
  assert.deepEqual(report.errors.map((error) => error.accountId).sort(), ['bad-credentials', 'malformed', 'network']);
  assert.match(report.errors.find((error) => error.accountId === 'bad-credentials').message, /cannot read credentials/);
  assert.match(report.errors.find((error) => error.accountId === 'network').message, /socket closed/);
  assert.match(report.errors.find((error) => error.accountId === 'malformed').message, /no quota windows/);
});

test('loadAccounts rejects retired opencode provider', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'quota-pulse-provider-'));
  const config = join(directory, 'accounts.json');
  await writeFile(config, JSON.stringify({ accounts: [{ id: 'legacy', provider: 'opencode' }] }));
  await assert.rejects(loadAccounts(config), /must be claude, codex, or antigravity/);
});

test('printHuman removes repeated provider and account names', () => {
  const lines = [];
  printHuman({
    accounts: [{
      provider: 'codex', accountId: 'codex', accountLabel: 'codex',
      windows: [{ label: 'primary', percentUsed: 17, resetsAt: '2026-07-28T23:40:29.000Z' }],
    }],
    errors: [{ provider: 'antigravity', accountId: 'antigravity', message: 'antigravity: invalid credentials' }],
  }, { write: (line) => lines.push(line) });
  assert.deepEqual(lines, [
    'Codex\n',
    '  Primary: 17% used; resets Jul 29, 2026, 05:10:29 AM GMT+5:30\n',
    'Antigravity: invalid credentials\n',
  ]);
});
