import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { readJson } from './fs.js';
import { requestJson } from './http.js';
import { ProviderError, UsageError } from './errors.js';
import { findGenericPasswordEntries, readGenericPassword } from './keychain.js';

const DEFAULT_PATHS = {
  claude: join(homedir(), '.claude', '.credentials.json'),
  codex: join(homedir(), '.codex', 'auth.json'),
  antigravity: join(homedir(), '.gemini', 'antigravity-cli', 'antigravity-oauth-token'),
};

const DEFAULT_ENDPOINTS = {
  claude: 'https://api.anthropic.com/api/oauth/usage',
  codex: 'https://chatgpt.com/backend-api/wham/usage',
  antigravity: 'https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota',
};

function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function percentageUsed(used, limit) {
  if (number(used) === undefined || !limit) return undefined;
  return Math.max(0, Math.min(100, (used / limit) * 100));
}

function iso(value) {
  if (!value) return undefined;
  const date = new Date(typeof value === 'number' && value < 1_000_000_000_000 ? value * 1000 : value);
  return Number.isNaN(date.valueOf()) ? undefined : date.toISOString();
}

function window(key, label, usedPercent, resetsAt, limit, used) {
  const percent = number(usedPercent);
  return {
    key,
    label,
    percentUsed: percent === undefined ? undefined : Math.max(0, Math.min(100, percent)),
    remainingPercent: percent === undefined ? undefined : Math.max(0, 100 - percent),
    resetsAt: iso(resetsAt),
    limit: number(limit),
    used: number(used),
  };
}

function tokenFor(provider, credentials) {
  const candidates = provider === 'claude'
    ? [credentials?.claudeAiOauth?.accessToken, credentials?.accessToken, credentials?.access_token]
    : [credentials?.tokens?.access_token, credentials?.token?.access_token, credentials?.token?.accessToken, credentials?.access_token, credentials?.accessToken, credentials?.token];
  return candidates.find((candidate) => typeof candidate === 'string' && candidate.length > 0);
}

function credentialsFromRaw(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return { access_token: raw };
  }
}

export function parseAntigravityKeychainCredentials(raw) {
  if (!raw) return undefined;
  const prefix = 'go-keyring-base64:';
  const value = raw.startsWith(prefix) ? Buffer.from(raw.slice(prefix.length), 'base64').toString('utf8') : raw;
  return credentialsFromRaw(value);
}

async function antigravityKeychainCredentials() {
  return parseAntigravityKeychainCredentials(await readGenericPassword('gemini', 'antigravity'));
}

async function claudeKeychainCredentials() {
  const currentAccount = userInfo().username;
  const currentRaw = await readGenericPassword('Claude Code-credentials', currentAccount);
  if (currentRaw) {
    const currentCredentials = credentialsFromRaw(currentRaw);
    if (tokenFor('claude', currentCredentials)) return [currentCredentials];
  }
  const services = await findGenericPasswordEntries('Claude Code-credentials');
  const credentials = [];
  for (const { service, account } of services) {
    const raw = await readGenericPassword(service, account);
    if (raw) credentials.push(credentialsFromRaw(raw));
  }
  return credentials;
}

async function credentialCandidates(account) {
  if (account.token) return [{ access_token: account.token }];
  const environmentToken = process.env[`PODIUM_${account.provider.toUpperCase()}_TOKEN`]
    || (account.provider === 'antigravity' ? process.env.AGY_ACCESS_TOKEN : undefined);
  if (environmentToken) return [{ access_token: environmentToken }];
  if (account.provider === 'antigravity' && !account.credentialsPath) {
    const credentials = await antigravityKeychainCredentials();
    if (credentials) return [credentials];
  }
  const path = account.credentialsPath || DEFAULT_PATHS[account.provider];
  try {
    return [await readJson(path)];
  } catch (error) {
    if (account.provider === 'claude' && !account.credentialsPath) {
      const credentials = await claudeKeychainCredentials();
      if (credentials.length > 0) return credentials;
    }
    if (error.code === 'ENOENT') {
      throw new ProviderError(account.provider, `credentials not found at ${path}; configure credentialsPath or PODIUM_${account.provider.toUpperCase()}_TOKEN`);
    }
    throw new ProviderError(account.provider, `cannot read credentials at ${path}: ${error.message}`);
  }
}

function ensureWindows(provider, windows) {
  if (windows.length === 0) throw new ProviderError(provider, 'usage response contained no quota windows');
  return windows;
}

export async function loadCredentials(account) {
  return (await credentialCandidates(account))[0];
}

export function parseClaudeUsage(payload) {
  const fiveHour = payload.five_hour || payload.fiveHour || payload.primary;
  const sevenDay = payload.seven_day || payload.sevenDay || payload.secondary;
  const toWindow = (key, label, source) => source && window(
    key,
    label,
    source.utilization ?? source.used_percentage ?? percentageUsed(source.used, source.limit),
    source.resets_at ?? source.reset_at ?? source.resetsAt,
    source.limit,
    source.used,
  );
  return [toWindow('five_hour', '5 hour', fiveHour), toWindow('seven_day', '7 day', sevenDay)].filter(Boolean);
}

export function parseCodexUsage(payload) {
  const rateLimit = payload.rate_limit ?? payload.rateLimit ?? payload;
  const primary = rateLimit.primary_window ?? rateLimit.primaryWindow ?? rateLimit.primary;
  const secondary = rateLimit.secondary_window ?? rateLimit.secondaryWindow ?? rateLimit.secondary;
  const toWindow = (key, label, source) => source && window(
    key,
    label,
    source.used_percent ?? source.usedPercent ?? source.utilization ?? percentageUsed(source.used, source.limit),
    source.reset_at ?? source.resets_at ?? source.resetAt,
    source.limit,
    source.used,
  );
  return [toWindow('primary', 'primary', primary), toWindow('secondary', 'secondary', secondary)].filter(Boolean);
}

export function parseAntigravityUsage(payload) {
  if (Array.isArray(payload.buckets)) {
    return payload.buckets.map((bucket, index) => {
      const remaining = bucket.remainingFraction ?? bucket.remaining_fraction;
      const usedPercent = number(remaining) === undefined
        ? bucket.usedPercent ?? bucket.used_percent
        : (1 - remaining) * 100;
      const model = bucket.modelId ?? bucket.model_id ?? 'Antigravity';
      return window(
        `${model}:${bucket.window ?? index}`,
        model,
        usedPercent,
        bucket.resetTime ?? bucket.reset_at ?? bucket.resetsAt,
        bucket.limit,
        bucket.used,
      );
    });
  }
  const groups = payload.response?.groups ?? payload.quotaSummary?.groups ?? payload.groups ?? [];
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((group, groupIndex) => {
    const buckets = group.buckets ?? group.quotaBuckets ?? [];
    if (!Array.isArray(buckets)) return [];
    return buckets.map((bucket, bucketIndex) => {
      const remaining = bucket.remainingFraction ?? bucket.remaining_fraction;
      const usedPercent = number(remaining) === undefined
        ? bucket.usedPercent ?? bucket.used_percent
        : (1 - remaining) * 100;
      const groupName = group.displayName ?? group.name ?? 'Antigravity';
      const bucketName = bucket.displayName ?? bucket.window ?? bucket.period ?? 'quota';
      return window(
        bucket.bucketId ?? bucket.id ?? `${groupIndex}:${bucketIndex}`,
        `${groupName} ${bucketName}`,
        usedPercent,
        bucket.resetTime ?? bucket.reset_at ?? bucket.resetsAt,
        bucket.limit,
        bucket.used,
      );
    });
  });
}

function snapshot(account, windows, raw) {
  return {
    provider: account.provider,
    accountId: account.id,
    accountLabel: account.label ?? account.id,
    fetchedAt: new Date().toISOString(),
    windows,
    raw,
  };
}

export async function fetchUsage(account, options = {}) {
  if (account.provider === 'claude') {
    let lastError;
    for (const credentials of await credentialCandidates(account)) {
      const token = tokenFor('claude', credentials);
      if (!token) continue;
      try {
        const payload = await requestJson('claude', account.endpoint || DEFAULT_ENDPOINTS.claude, {
          headers: { authorization: `Bearer ${token}`, 'anthropic-version': '2023-06-01', 'x-app': 'cli' },
          ...options,
        });
        return snapshot(account, ensureWindows('claude', parseClaudeUsage(payload)), payload);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError ?? new ProviderError('claude', 'access token missing from credentials');
  }
  const credentials = await loadCredentials(account);
  const token = tokenFor(account.provider, credentials);
  if (!token) throw new ProviderError(account.provider, 'access token missing from credentials');
  const endpoint = account.endpoint || DEFAULT_ENDPOINTS[account.provider];
  const authorization = `Bearer ${token}`;
  if (account.provider === 'codex') {
    const payload = await requestJson('codex', endpoint, {
      headers: { authorization },
      ...options,
    });
    return snapshot(account, ensureWindows('codex', parseCodexUsage(payload)), payload);
  }
  if (account.provider === 'antigravity') {
    const payload = await requestJson('antigravity', endpoint, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: account.requestBody ?? {},
      ...options,
    });
    return snapshot(account, ensureWindows('antigravity', parseAntigravityUsage(payload)), payload);
  }
  throw new UsageError(`unsupported provider: ${account.provider}`);
}

export { DEFAULT_ENDPOINTS, DEFAULT_PATHS };
