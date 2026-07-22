import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collectUsage, runCli } from '../src/index.js';

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'podium-usage-'));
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
