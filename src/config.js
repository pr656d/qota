import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PROVIDERS } from './constants.js';
import { UsageError } from './errors.js';
import { readJson } from './fs.js';
import { DEFAULT_PATHS } from './providers.js';

export const defaultConfigPath = () => process.env.PODIUM_USAGE_CONFIG || join(homedir(), '.podium', 'accounts.json');
export const defaultOutputPath = () => join(homedir(), '.podium', 'usage.json');

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function validateAccount(account, index) {
  if (!account || typeof account !== 'object') throw new UsageError(`accounts[${index}] must be an object`);
  if (!PROVIDERS.has(account.provider)) throw new UsageError(`accounts[${index}].provider must be claude, codex, gemini, antigravity, or opencode`);
  if (!account.id || typeof account.id !== 'string') throw new UsageError(`accounts[${index}].id must be a non-empty string`);
  if (account.credentialsPath !== undefined && typeof account.credentialsPath !== 'string') {
    throw new UsageError(`accounts[${index}].credentialsPath must be a string`);
  }
  if (account.endpoint !== undefined && typeof account.endpoint !== 'string') {
    throw new UsageError(`accounts[${index}].endpoint must be a string`);
  }
  if (account.loadEndpoint !== undefined && typeof account.loadEndpoint !== 'string') {
    throw new UsageError(`accounts[${index}].loadEndpoint must be a string`);
  }
  if (account.project !== undefined && typeof account.project !== 'string') {
    throw new UsageError(`accounts[${index}].project must be a string`);
  }
  return account;
}

export async function loadAccounts(configPath = defaultConfigPath()) {
  if (await exists(configPath)) {
    const config = await readJson(configPath);
    if (!Array.isArray(config.accounts)) throw new UsageError(`${configPath}: expected accounts array`);
    const accounts = config.accounts.map(validateAccount);
    const ids = new Set();
    for (const account of accounts) {
      if (ids.has(account.id)) throw new UsageError(`${configPath}: duplicate account id ${account.id}`);
      ids.add(account.id);
    }
    return accounts;
  }

  const discovered = [];
  for (const provider of PROVIDERS) {
    const environmentToken = process.env[`PODIUM_${provider.toUpperCase()}_TOKEN`];
    if (environmentToken || await exists(DEFAULT_PATHS[provider])) {
      discovered.push({ id: provider, label: provider, provider, credentialsPath: DEFAULT_PATHS[provider] });
    }
  }
  if (discovered.length === 0) {
    throw new UsageError(`no accounts found; add ${configPath} or set PODIUM_CLAUDE_TOKEN, PODIUM_CODEX_TOKEN, or PODIUM_GEMINI_TOKEN`);
  }
  return discovered;
}
