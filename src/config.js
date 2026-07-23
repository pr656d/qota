import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CPA_URL, PROVIDERS } from './constants.js';
import { UsageError } from './errors.js';
import { readJson } from './fs.js';

export const qotaDirectory = () => join(homedir(), '.qota');
export const defaultConfigPath = () => process.env.QOTA_CONFIG || join(qotaDirectory(), 'config.json');
export const defaultOutputPath = () => join(homedir(), '.podium', 'usage.json');

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function normalizeUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new UsageError('CLIProxyAPI URL must be a non-empty string');
  return value.replace(/\/+$/, '');
}

export async function loadCpaConfig(configPath = defaultConfigPath(), overrides = {}) {
  let fileConfig = {};
  if (await exists(configPath)) {
    fileConfig = await readJson(configPath);
    if (!fileConfig || typeof fileConfig !== 'object' || Array.isArray(fileConfig)) {
      throw new UsageError(`${configPath}: expected JSON object`);
    }
  }
  const url = normalizeUrl(overrides.cpaUrl || fileConfig.cpaUrl || fileConfig.url || DEFAULT_CPA_URL);
  const managementKey = overrides.managementKey || fileConfig.managementKey;
  if (typeof managementKey !== 'string' || managementKey === '') {
    throw new UsageError('qota is not configured; run qota setup');
  }
  return { url, managementKey };
}

export async function writeCpaConfig(configPath = defaultConfigPath(), config) {
  const { writeJsonAtomic } = await import('./fs.js');
  await writeJsonAtomic(configPath, config);
}

export function validateProvider(provider) {
  if (!PROVIDERS.has(provider)) throw new UsageError(`--provider must be claude, codex, or antigravity`);
  return provider;
}
