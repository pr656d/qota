import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_POLL_INTERVAL_SECONDS, DEFAULT_TIMEOUT_MS, FORMAT_VERSION } from './constants.js';
import { defaultConfigPath, defaultOutputPath, loadCpaConfig, validateProvider } from './config.js';
import { UsageError } from './errors.js';
import { writeJsonAtomic } from './fs.js';
import { discoverAccounts, fetchUsage } from './providers.js';
import { setupQota } from './setup.js';

const HELP = `qota <command> [options]

Commands:
  setup                Install and configure local CLIProxyAPI sidecar
  list                 Fetch current quota for configured accounts
  poll                 Poll quotas and write ~/.podium/usage.json

Options:
  --json               Print machine-readable JSON
  --providers <names>  Setup OAuth providers, default codex,antigravity
  --config <path>      Qota config, default ~/.qota/config.json
  --provider <name>    Filter claude, codex, or antigravity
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
    else if (['--config', '--provider', '--providers', '--timeout', '--interval', '--output', '--cpa-url', '--management-key'].includes(value)) {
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

export async function collectUsage({ config, provider, timeoutMs, fetchImpl, cpaUrl, managementKey, cpaConfig, discoverAccountsImpl = discoverAccounts, fetchUsageImpl = fetchUsage } = {}) {
  if (provider) validateProvider(provider);
  const cpa = cpaConfig || await loadCpaConfig(config || defaultConfigPath(), { cpaUrl, managementKey });
  let accounts = await discoverAccountsImpl(cpa, { timeoutMs, fetchImpl });
  if (provider) accounts = accounts.filter((account) => account.provider === provider);
  if (accounts.length === 0) throw new UsageError(`no accounts match provider ${provider}`);
  const settled = await Promise.allSettled(accounts.map((account) => fetchUsageImpl(cpa, account, { timeoutMs, fetchImpl })));
  const snapshots = [];
  const errors = [];
  for (let index = 0; index < settled.length; index += 1) {
    const result = settled[index];
    if (result.status === 'fulfilled') snapshots.push(publicSnapshot(result.value));
    else errors.push({ provider: accounts[index].provider, accountId: accounts[index].id, message: result.reason.message });
  }
  return { version: FORMAT_VERSION, generatedAt: new Date().toISOString(), accounts: snapshots, errors };
}

function titleCase(value) {
  return value.replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatPercent(value) {
  if (value === undefined) return 'unknown';
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

function formatReset(value) {
  if (!value) return 'unknown';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
  });
}

function printHuman(report, output = process.stdout) {
  if (report.accounts.length === 0) output.write('No quota data.\n');
  for (const account of report.accounts) {
    const provider = titleCase(account.provider);
    const label = account.accountLabel?.toLowerCase() === account.provider.toLowerCase()
      ? ''
      : ` (${account.accountLabel})`;
    output.write(`${provider}${label}\n`);
    let currentGroup;
    for (const quota of account.windows) {
      if (quota.group && quota.group !== currentGroup) {
        currentGroup = quota.group;
        output.write(`  ${quota.group}\n`);
      }
      const efforts = quota.efforts?.length ? `; efforts ${quota.efforts.map(titleCase).join(', ')}` : '';
      output.write(`${quota.group ? '    ' : '  '}${quota.label}: ${formatPercent(quota.percentUsed)} used; resets ${formatReset(quota.resetsAt)}${efforts}\n`);
    }
    if (account.windows.length === 0) output.write('  No quota windows returned.\n');
  }
  for (const error of report.errors) {
    const provider = titleCase(error.provider);
    const account = error.accountId === error.provider ? '' : ` (${error.accountId})`;
    const prefix = `${error.provider}: `;
    const message = error.message.startsWith(prefix) ? error.message.slice(prefix.length) : error.message;
    output.write(`${provider}${account}: ${message}\n`);
  }
}

async function pollOnce(options, dependencies) {
  const report = await collectUsage({
    config: options.config,
    provider: options.provider,
    cpaUrl: options['cpa-url'],
    managementKey: options['management-key'],
    cpaConfig: dependencies.cpaConfig,
    timeoutMs: toNumber(options.timeout, '--timeout', DEFAULT_TIMEOUT_MS),
    fetchImpl: dependencies.fetchImpl,
  });
  await (dependencies.writeJson ?? writeJsonAtomic)(options.output || defaultOutputPath(), report);
  if (options.json) dependencies.output.write(`${JSON.stringify(report)}\n`);
  else dependencies.output.write(`Wrote ${options.output || defaultOutputPath()}\n`);
  return report;
}

function detachPoll(argv, output) {
  const childArgs = [fileURLToPath(new URL('../bin/qota.js', import.meta.url)), 'poll', ...argv.filter((value) => value !== '--background')];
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
  if (!['setup', 'list', 'poll'].includes(options.command)) throw new UsageError(`unknown command: ${options.command}`);
  if (options.command === 'setup') {
    if (options.background || options.json || options.provider || options.interval || options.output || options.once) {
      throw new UsageError('setup accepts only --providers and --config');
    }
    return setupQota({ providers: options.providers, configPath: options.config, output, dependencies });
  }
  if (options.background && options.command !== 'poll') throw new UsageError('--background only works with poll');
  if (options.background) return detachPoll(argv, output);
  const context = { ...dependencies, output };
  if (options.command === 'list') {
    const report = await collectUsage({
      config: options.config,
      provider: options.provider,
      cpaUrl: options['cpa-url'],
      managementKey: options['management-key'],
      cpaConfig: dependencies.cpaConfig,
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
