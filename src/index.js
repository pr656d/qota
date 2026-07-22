import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_POLL_INTERVAL_SECONDS, DEFAULT_TIMEOUT_MS, FORMAT_VERSION } from './constants.js';
import { defaultConfigPath, defaultOutputPath, loadAccounts } from './config.js';
import { UsageError } from './errors.js';
import { writeJsonAtomic } from './fs.js';
import { fetchUsage } from './providers.js';

const HELP = `podium-usage <command> [options]

Commands:
  list                 Fetch current quota for configured accounts
  poll                 Poll quotas and write ~/.podium/usage.json

Options:
  --json               Print machine-readable JSON
  --config <path>      Accounts config, default ~/.podium/accounts.json
  --provider <name>    Filter claude, codex, gemini, antigravity, or opencode
  --timeout <ms>       HTTP timeout, default 15000
  --interval <seconds> Poll cadence, default 60
  --output <path>      Poll output, default ~/.podium/usage.json
  --once               Poll once then exit
  --background         Detach poll process
  --help               Show help
`;

function parseArguments(argv) {
  const [command = 'list', ...rest] = argv;
  if (command === '--help' || command === '-h') return { command: 'help' };
  const options = { command, json: false, once: false, background: false };
  for (let index = 0; index < rest.length; index += 1) {
    const value = rest[index];
    if (value === '--json') options.json = true;
    else if (value === '--once') options.once = true;
    else if (value === '--background') options.background = true;
    else if (value === '--help' || value === '-h') options.command = 'help';
    else if (['--config', '--provider', '--timeout', '--interval', '--output'].includes(value)) {
      const next = rest[index + 1];
      if (!next || next.startsWith('--')) throw new UsageError(`${value} requires a value`);
      options[value.slice(2)] = next;
      index += 1;
    } else throw new UsageError(`unknown option: ${value}`);
  }
  return options;
}

function toNumber(value, name, fallback) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new UsageError(`${name} must be a positive number`);
  return number;
}

function publicSnapshot(snapshot) {
  const { raw, ...publicValue } = snapshot;
  return publicValue;
}

export async function collectUsage({ config, provider, timeoutMs, fetchImpl } = {}) {
  let accounts = await loadAccounts(config || defaultConfigPath());
  if (provider) accounts = accounts.filter((account) => account.provider === provider);
  if (accounts.length === 0) throw new UsageError(`no accounts match provider ${provider}`);
  const settled = await Promise.allSettled(accounts.map((account) => fetchUsage(account, { timeoutMs, fetchImpl })));
  const snapshots = [];
  const errors = [];
  for (let index = 0; index < settled.length; index += 1) {
    const result = settled[index];
    if (result.status === 'fulfilled') snapshots.push(publicSnapshot(result.value));
    else errors.push({ provider: accounts[index].provider, accountId: accounts[index].id, message: result.reason.message });
  }
  return { version: FORMAT_VERSION, generatedAt: new Date().toISOString(), accounts: snapshots, errors };
}

function printHuman(report, output = process.stdout) {
  if (report.accounts.length === 0) output.write('No quota data.\n');
  for (const account of report.accounts) {
    output.write(`${account.provider} ${account.accountLabel}\n`);
    for (const quota of account.windows) {
      const used = quota.percentUsed === undefined ? 'unknown' : `${quota.percentUsed.toFixed(1)}%`;
      const reset = quota.resetsAt ?? 'unknown';
      output.write(`  ${quota.label}: ${used} used, reset ${reset}\n`);
    }
    if (account.windows.length === 0) output.write('  No quota windows returned.\n');
  }
  for (const error of report.errors) output.write(`${error.provider} ${error.accountId}: ${error.message}\n`);
}

async function pollOnce(options, dependencies) {
  const report = await collectUsage({
    config: options.config,
    provider: options.provider,
    timeoutMs: toNumber(options.timeout, '--timeout', DEFAULT_TIMEOUT_MS),
    fetchImpl: dependencies.fetchImpl,
  });
  await (dependencies.writeJson ?? writeJsonAtomic)(options.output || defaultOutputPath(), report);
  if (options.json) dependencies.output.write(`${JSON.stringify(report)}\n`);
  else dependencies.output.write(`Wrote ${options.output || defaultOutputPath()}\n`);
  return report;
}

function detachPoll(argv, output) {
  const childArgs = [fileURLToPath(new URL('../bin/podium-usage.js', import.meta.url)), 'poll', ...argv.filter((value) => value !== '--background')];
  const child = spawn(process.execPath, childArgs, { detached: true, stdio: 'ignore' });
  child.unref();
  output.write(`Started poll process ${child.pid}\n`);
}

export async function runCli(argv, dependencies = {}) {
  const options = parseArguments(argv);
  const output = dependencies.output ?? process.stdout;
  if (options.command === 'help') {
    output.write(HELP);
    return;
  }
  if (!['list', 'poll'].includes(options.command)) throw new UsageError(`unknown command: ${options.command}`);
  if (options.background && options.command !== 'poll') throw new UsageError('--background only works with poll');
  if (options.background) return detachPoll(argv, output);
  const context = { ...dependencies, output };
  if (options.command === 'list') {
    const report = await collectUsage({
      config: options.config,
      provider: options.provider,
      timeoutMs: toNumber(options.timeout, '--timeout', DEFAULT_TIMEOUT_MS),
      fetchImpl: dependencies.fetchImpl,
    });
    if (options.json) output.write(`${JSON.stringify(report)}\n`);
    else printHuman(report, output);
    if (report.accounts.length === 0) process.exitCode = 1;
    return report;
  }
  const intervalMs = toNumber(options.interval, '--interval', DEFAULT_POLL_INTERVAL_SECONDS) * 1000;
  const report = await pollOnce(options, context);
  if (options.once) return report;
  const timer = setInterval(() => {
    pollOnce(options, context).catch((error) => dependencies.error?.write(`${error.message}\n`) ?? process.stderr.write(`${error.message}\n`));
  }, intervalMs);
  const stop = () => {
    clearInterval(timer);
    process.exitCode = 0;
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return new Promise(() => {});
}

export { HELP, parseArguments, printHuman };
