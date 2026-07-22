import { homedir } from 'node:os';
import { join } from 'node:path';
import { readJson } from './fs.js';
import { requestJson } from './http.js';
import { ProviderError, UsageError } from './errors.js';

const DEFAULT_PATHS = {
  claude: join(homedir(), '.claude', '.credentials.json'),
  codex: join(homedir(), '.codex', 'auth.json'),
  gemini: join(homedir(), '.gemini', 'oauth_creds.json'),
  antigravity: join(homedir(), '.gemini', 'antigravity-cli', 'antigravity-oauth-token'),
  opencode: join(homedir(), '.local', 'share', 'opencode', 'auth.json'),
};

const DEFAULT_ENDPOINTS = {
  claude: 'https://api.anthropic.com/api/oauth/usage',
  codex: 'https://chatgpt.com/backend-api/wham/usage',
  gemini: 'https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels',
  antigravity: 'https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary',
};

const ANTIGRAVITY_LOAD_ENDPOINT = 'https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist';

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
    : [credentials?.tokens?.access_token, credentials?.access_token, credentials?.accessToken, credentials?.token];
  return candidates.find((candidate) => typeof candidate === 'string' && candidate.length > 0);
}

function projectFrom(value) {
  if (!value || typeof value !== 'object') return undefined;
  if (typeof value.cloudaicompanionProject === 'string') return value.cloudaicompanionProject;
  if (typeof value.cloudAiCompanionProject === 'string') return value.cloudAiCompanionProject;
  for (const child of Object.values(value)) {
    const project = projectFrom(child);
    if (project) return project;
  }
  return undefined;
}

function ensureWindows(provider, windows) {
  if (windows.length === 0) throw new ProviderError(provider, 'usage response contained no quota windows');
  return windows;
}

export async function loadCredentials(account) {
  if (account.token) return { access_token: account.token };
  const environmentToken = process.env[`PODIUM_${account.provider.toUpperCase()}_TOKEN`]
    || (account.provider === 'antigravity' ? process.env.AGY_ACCESS_TOKEN : undefined);
  if (environmentToken) return { access_token: environmentToken };
  const path = account.credentialsPath || DEFAULT_PATHS[account.provider];
  try {
    return await readJson(path);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new ProviderError(account.provider, `credentials not found at ${path}; configure credentialsPath or PODIUM_${account.provider.toUpperCase()}_TOKEN`);
    }
    throw new ProviderError(account.provider, `cannot read credentials at ${path}: ${error.message}`);
  }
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

function geminiWindows(payload) {
  const models = payload.models ?? payload.availableModels ?? [];
  const windows = [];
  for (const model of models) {
    const quota = model.quotaInfo ?? model.quota_info ?? model.quota;
    if (!quota) continue;
    const entries = Array.isArray(quota) ? quota : [quota];
    for (const entry of entries) {
      const limit = entry.limit ?? entry.maxRequests ?? entry.max_requests;
      const used = entry.used ?? entry.usedRequests ?? entry.used_requests;
      const key = `${model.name ?? model.id ?? 'model'}:${entry.window ?? entry.period ?? windows.length}`;
      windows.push(window(
        key,
        `${model.displayName ?? model.name ?? 'Gemini'} ${entry.window ?? entry.period ?? 'quota'}`,
        entry.usedPercent ?? entry.used_percent ?? percentageUsed(used, limit),
        entry.resetAt ?? entry.reset_at ?? entry.resetsAt,
        limit,
        used,
      ));
    }
  }
  return windows;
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
  if (account.provider === 'opencode') {
    throw new ProviderError('opencode', 'no provider-level quota endpoint; OpenCode stores credentials for underlying providers, so configure and query that provider directly');
  }
  const credentials = await loadCredentials(account);
  const token = tokenFor(account.provider, credentials);
  if (!token) throw new ProviderError(account.provider, 'access token missing from credentials');
  const endpoint = account.endpoint || DEFAULT_ENDPOINTS[account.provider];
  const authorization = `Bearer ${token}`;

  if (account.provider === 'claude') {
    const payload = await requestJson('claude', endpoint, {
      headers: { authorization, 'anthropic-version': '2023-06-01', 'x-app': 'cli' },
      ...options,
    });
    return snapshot(account, ensureWindows('claude', parseClaudeUsage(payload)), payload);
  }
  if (account.provider === 'codex') {
    const payload = await requestJson('codex', endpoint, {
      headers: { authorization },
      ...options,
    });
    return snapshot(account, ensureWindows('codex', parseCodexUsage(payload)), payload);
  }
  if (account.provider === 'gemini') {
    const payload = await requestJson('gemini', endpoint, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: account.requestBody ?? { metadata: { ideType: 'GEMINI_CLI', pluginType: 'GEMINI' } },
      ...options,
    });
    return snapshot(account, geminiWindows(payload), payload);
  }
  if (account.provider === 'antigravity') {
    const headers = { authorization, 'content-type': 'application/json', 'user-agent': 'antigravity/cli' };
    const loadPayload = account.project ? undefined : await requestJson('antigravity', account.loadEndpoint || ANTIGRAVITY_LOAD_ENDPOINT, {
      method: 'POST',
      headers,
      body: { metadata: { ideType: 'ANTIGRAVITY', pluginType: 'ANTIGRAVITY' } },
      ...options,
    });
    const project = account.project || projectFrom(loadPayload);
    if (!project) throw new ProviderError('antigravity', 'loadCodeAssist response did not include cloudaicompanionProject; set account.project to override');
    const payload = await requestJson('antigravity', endpoint, {
      method: 'POST',
      headers,
      body: { project },
      ...options,
    });
    return snapshot(account, ensureWindows('antigravity', parseAntigravityUsage(payload)), payload);
  }
  throw new UsageError(`unsupported provider: ${account.provider}`);
}

export { ANTIGRAVITY_LOAD_ENDPOINT, DEFAULT_ENDPOINTS, DEFAULT_PATHS };
