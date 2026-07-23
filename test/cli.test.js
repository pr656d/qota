import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadCpaConfig } from '../src/config.js';
import { collectUsage, printHuman, runCli } from '../src/index.js';
import { targetAssetName } from '../src/setup.js';

const CPA = { url: 'http://cpa.test', managementKey: 'management-key' };

function cpaFetch() {
  return async (url, init) => {
    assert.equal(init.headers.authorization, 'Bearer management-key');
    if (url === 'http://cpa.test/v0/management/auth-files') {
      return new Response(JSON.stringify({ files: [
        { auth_index: 'codex-good', provider: 'codex', email: 'codex@example.test' },
        { auth_index: 'antigravity-good', provider: 'antigravity', email: 'ag@example.test' },
      ] }), { status: 200 });
    }
    if (url === 'http://cpa.test/v0/management/model-definitions/antigravity') {
      return new Response(JSON.stringify({ models: [
        { id: 'gemini-3.6-flash-high', display_name: 'Gemini 3.6 Flash', thinking: { levels: ['low', 'medium', 'high'] } },
        { id: 'claude-sonnet-4-6', display_name: 'Claude Sonnet 4.6 (Thinking)' },
      ] }), { status: 200 });
    }
    assert.equal(url, 'http://cpa.test/v0/management/api-call');
    const body = JSON.parse(init.body);
    if (body.auth_index === 'codex-good') {
      return new Response(JSON.stringify({ status_code: 200, body: JSON.stringify({ rate_limit: { primary_window: { used_percent: 25 }, secondary_window: { used_percent: 50 } } }) }), { status: 200 });
    }
    if (body.url.includes('loadCodeAssist')) {
      return new Response(JSON.stringify({ status_code: 200, body: JSON.stringify({ cloudaicompanionProject: { id: 'project-1' } }) }), { status: 200 });
    }
    return new Response(JSON.stringify({ status_code: 200, body: JSON.stringify({ models: {
      'gemini-3.6-flash-tiered': { displayName: 'Gemini 3.6 Flash', quotaInfo: { remainingFraction: 0.75 } },
      'claude-sonnet-4-6': { displayName: 'Claude Sonnet 4.6 (Thinking)', quotaInfo: { remainingFraction: 0.4 } },
    } }) }), { status: 200 });
  };
}

test('loadCpaConfig reads qota config', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'qota-'));
  const config = join(directory, 'config.json');
  await writeFile(config, JSON.stringify(CPA));
  assert.deepEqual(await loadCpaConfig(config), CPA);
});

test('setup provisions local config, OAuth providers, and CPA sidecar', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'qota-setup-'));
  const config = join(directory, 'config.json');
  const commands = [];
  const lines = [];
  const result = await runCli(['setup', '--providers', 'codex,antigravity', '--config', config], {
    output: { write: (value) => lines.push(value) },
    binary: 'cliproxyapi',
    randomBytes: () => Buffer.alloc(32, 1),
    runner: async (command, args) => commands.push([command, args]),
    startCpa: (binary, cpaConfigPath) => {
      assert.equal(binary, 'cliproxyapi');
      assert.equal(cpaConfigPath, join(directory, 'cliproxyapi.yaml'));
      return 4321;
    },
  });
  assert.deepEqual(commands, [
    ['cliproxyapi', ['-config', join(directory, 'cliproxyapi.yaml'), '-codex-login']],
    ['cliproxyapi', ['-config', join(directory, 'cliproxyapi.yaml'), '-antigravity-login']],
  ]);
  assert.deepEqual(result.providers, ['codex', 'antigravity']);
  assert.equal(result.pid, 4321);
  assert.match(lines.at(-1), /qota is ready/);
  const saved = JSON.parse(await (await import('node:fs/promises')).readFile(config, 'utf8'));
  assert.equal(saved.url, 'http://127.0.0.1:8317');
  assert.equal(saved.managementKey, '01'.repeat(32));
  const cpaYaml = await (await import('node:fs/promises')).readFile(join(directory, 'cliproxyapi.yaml'), 'utf8');
  assert.match(cpaYaml, /host: "127\.0\.0\.1"/);
  assert.match(cpaYaml, /allow-remote: false/);
  assert.match(cpaYaml, /auth-dir: .+auth/);
});

test('setup rejects unknown OAuth providers', async () => {
  await assert.rejects(runCli(['setup', '--providers', 'claude'], { output: { write() {} }, binary: 'cliproxyapi' }), /only supports codex or antigravity/);
});

test('setup downloader picks CPA release asset for supported platforms', () => {
  assert.equal(targetAssetName('7.2.95', 'darwin', 'arm64'), 'CLIProxyAPI_7.2.95_darwin_aarch64.tar.gz');
  assert.equal(targetAssetName('7.2.95', 'linux', 'x64'), 'CLIProxyAPI_7.2.95_linux_amd64.tar.gz');
  assert.equal(targetAssetName('7.2.95', 'win32', 'x64'), 'CLIProxyAPI_7.2.95_windows_amd64.zip');
});

test('collectUsage discovers CPA accounts and excludes raw responses', async () => {
  const report = await collectUsage({ cpaConfig: CPA, fetchImpl: cpaFetch(), timeoutMs: 100 });
  assert.deepEqual(report.accounts.map((account) => account.provider), ['codex', 'antigravity']);
  assert.equal(report.accounts[1].windows[0].group, 'Claude/GPT');
  assert.equal('raw' in report.accounts[0], false);
});

test('poll --once atomically writes stable JSON schema', async () => {
  const chunks = [];
  let written;
  await runCli(['poll', '--once', '--json', '--output', '/virtual/usage.json'], {
    cpaConfig: CPA,
    fetchImpl: cpaFetch(),
    output: { write: (value) => chunks.push(value) },
    writeJson: async (path, value) => { written = { path, value }; },
  });
  assert.equal(written.path, '/virtual/usage.json');
  assert.equal(written.value.version, 1);
  assert.equal(JSON.parse(chunks[0]).accounts[0].accountId, 'codex-good');
});

test('collectUsage isolates malformed CPA data and network errors', async () => {
  const discoverAccountsImpl = async () => [
    { id: 'good', label: 'Good', provider: 'codex', authIndex: 'good' },
    { id: 'bad-response', label: 'Bad', provider: 'antigravity', authIndex: 'bad' },
    { id: 'network', label: 'Network', provider: 'codex', authIndex: 'network' },
  ];
  const fetchUsageImpl = async (_cpa, account) => {
    if (account.id === 'good') return { provider: 'codex', accountId: 'good', accountLabel: 'Good', fetchedAt: '2026-07-22T00:00:00Z', windows: [{ key: '5h', label: '5 hour', percentUsed: 5 }] };
    if (account.id === 'bad-response') throw new Error('antigravity: fetchAvailableModels response contained no model quotas');
    throw new Error('codex: socket closed');
  };
  const report = await collectUsage({ cpaConfig: CPA, discoverAccountsImpl, fetchUsageImpl });
  assert.deepEqual(report.accounts.map((account) => account.accountId), ['good']);
  assert.deepEqual(report.errors.map((error) => error.accountId).sort(), ['bad-response', 'network']);
  assert.match(report.errors.find((error) => error.accountId === 'bad-response').message, /no model quotas/);
});

test('printHuman groups Antigravity Gemini and Claude/GPT quotas', () => {
  const lines = [];
  printHuman({ accounts: [{ provider: 'antigravity', accountId: 'ag', accountLabel: 'Antigravity', windows: [
    { label: 'Gemini 3.6 Flash (High)', group: 'Gemini', percentUsed: 25 },
    { label: 'Claude Sonnet 4.6', group: 'Claude/GPT', percentUsed: 60 },
  ] }], errors: [] }, { write: (line) => lines.push(line) });
  assert.deepEqual(lines, [
    'Antigravity\n',
    '  Gemini\n',
    '    Gemini 3.6 Flash (High): 25% used; resets unknown\n',
    '  Claude/GPT\n',
    '    Claude Sonnet 4.6: 60% used; resets unknown\n',
  ]);
});
