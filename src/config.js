import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PROVIDERS } from './constants.js';
import { UsageError } from './errors.js';
import { readJson } from './fs.js';
import { DEFAULT_PATHS } from './providers.js';
import { findGenericPasswordServices, hasGenericPassword } from './keychain.js';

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
  if (!PROVIDERS.has(account.provider)) throw new UsageError(`accounts[${index}].provider must be claude, codex, or antigravity`);
  if (!account.id || typeof account.id !== 'string') throw new UsageError(`accounts[${index}].id must be a non-empty string`);
  if (account.credentialsPath !== undefined && typeof account.credentialsPath !== 'string') {
    throw new UsageError(`accounts[${index}].credentialsPath must be a string`);
  }
  if (account.endpoint !== undefined && typeof account.endpoint !== 'string') {
    throw new UsageError(`accounts[${index}].endpoint must be a string`);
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
    const hasClaudeKeychain = provider === 'claude' && (
      await hasGenericPassword('Claude Code-credentials') || (await findGenericPasswordServices('Claude Code-credentials-')).length > 0
    );
    const hasAntigravityKeychain = provider === 'antigravity' && await hasGenericPassword('gemini', 'antigravity');
    const hasCredentialFile = await exists(DEFAULT_PATHS[provider]);
    if (environmentToken || hasClaudeKeychain || hasAntigravityKeychain || hasCredentialFile) {
      discovered.push({
        id: provider,
        label: provider,
        provider,
        ...(hasCredentialFile && !hasClaudeKeychain && !hasAntigravityKeychain ? { credentialsPath: DEFAULT_PATHS[provider] } : {}),
      });
    }
  }
  if (discovered.length === 0) {
    throw new UsageError(`no accounts found; add ${configPath} or set PODIUM_CLAUDE_TOKEN, PODIUM_CODEX_TOKEN, or PODIUM_ANTIGRAVITY_TOKEN`);
  }
  return discovered;
}
