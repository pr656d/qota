import { ProviderError, UsageError } from './errors.js';
import { requestJson } from './http.js';

const MANAGEMENT_PATH = '/v0/management';
const CODEX_USAGE_URL = 'https://chatgpt.com/backend-api/wham/usage';
const GOOGLE_LOAD_ASSIST_URL = 'https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist';
const ANTIGRAVITY_MODELS_URL = 'https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels';

function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function iso(value) {
  if (!value) return undefined;
  const date = new Date(typeof value === 'number' && value < 1_000_000_000_000 ? value * 1000 : value);
  return Number.isNaN(date.valueOf()) ? undefined : date.toISOString();
}

function window({ key, label, remainingPercent, usedPercent, resetsAt, group, effort, efforts }) {
  const remaining = number(remainingPercent);
  const used = number(usedPercent) ?? (remaining === undefined ? undefined : 100 - remaining);
  return {
    key,
    label,
    ...(group ? { group } : {}),
    ...(effort ? { effort } : {}),
    ...(efforts?.length ? { efforts } : {}),
    percentUsed: used === undefined ? undefined : Math.max(0, Math.min(100, used)),
    remainingPercent: remaining === undefined ? (used === undefined ? undefined : Math.max(0, 100 - used)) : Math.max(0, Math.min(100, remaining)),
    resetsAt: iso(resetsAt),
  };
}

function accountId(raw, index) {
  return String(raw.auth_index || raw.authIndex || raw.id || raw.name || `${raw.provider || 'account'}-${index}`);
}

function accountLabel(raw, id) {
  return String(raw.label || raw.email || raw.name || raw.account || id);
}

function accountProvider(raw) {
  const provider = String(raw.provider || raw.type || '').toLowerCase();
  if (provider === 'gemini' || provider === 'gemini-cli') return 'gemini-cli';
  return provider;
}

function jwtPayload(value) {
  if (typeof value !== 'string') return undefined;
  const part = value.split('.')[1];
  if (!part) return undefined;
  try {
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return undefined;
  }
}

function codexAccountId(account) {
  const payload = jwtPayload(account.raw.id_token ?? account.raw.idToken);
  return payload?.chatgpt_account_id ?? payload?.['https://api.openai.com/auth']?.chatgpt_account_id;
}

export function normalizeCpaAccounts(payload) {
  const files = Array.isArray(payload) ? payload : payload.files;
  if (!Array.isArray(files)) throw new ProviderError('cliproxyapi', 'auth-files response contained no files array');
  return files.map((raw, index) => {
    const id = accountId(raw, index);
    return {
      id,
      label: accountLabel(raw, id),
      provider: accountProvider(raw),
      authIndex: String(raw.auth_index || raw.authIndex || id),
      raw,
    };
  });
}

export function parseCodexUsage(payload) {
  const rateLimit = payload.rate_limit ?? payload.rateLimit ?? payload;
  const primary = rateLimit.primary_window ?? rateLimit.primaryWindow ?? rateLimit.primary;
  const secondary = rateLimit.secondary_window ?? rateLimit.secondaryWindow ?? rateLimit.secondary;
  const convert = (fallbackKey, fallbackLabel, source) => {
    if (!source) return undefined;
    const seconds = number(source.limit_window_seconds ?? source.limitWindowSeconds);
    const isWeekly = seconds !== undefined && seconds >= 6 * 24 * 60 * 60;
    const isFiveHour = seconds !== undefined && seconds >= 4 * 60 * 60 && seconds <= 6 * 60 * 60;
    return window({
    key: isWeekly ? '7d' : isFiveHour ? '5h' : fallbackKey,
    label: isWeekly ? '7 day' : isFiveHour ? '5 hour' : fallbackLabel,
    usedPercent: source.used_percent ?? source.usedPercent ?? source.utilization,
    remainingPercent: source.remaining_percent ?? source.remainingPercent,
    resetsAt: source.reset_at ?? source.resets_at ?? source.resetAt,
    });
  };
  return [convert('5h', '5 hour', primary), convert('7d', '7 day', secondary)].filter(Boolean);
}

function effortFor(modelId, displayName, model) {
  const explicit = model.effort ?? model.reasoningEffort ?? model.reasoning_effort;
  if (typeof explicit === 'string' && explicit) return explicit;
  const fromName = /\((Low|Medium|High)\)$/i.exec(displayName)?.[1];
  if (fromName) return fromName.toLowerCase();
  const fromId = /-(low|medium|high)$/i.exec(modelId)?.[1];
  return fromId?.toLowerCase();
}

function quotaGroup(modelId, displayName) {
  const source = `${modelId} ${displayName}`.toLowerCase();
  return source.includes('claude') || source.includes('gpt') ? 'Claude/GPT' : 'Gemini';
}

function parseRawAntigravityUsage(payload) {
  const models = payload.models;
  if (!models || typeof models !== 'object' || Array.isArray(models)) return [];
  return Object.entries(models).flatMap(([modelId, model]) => {
    if (!model || typeof model !== 'object') return [];
    const quota = model.quotaInfo ?? model.quota_info;
    if (!quota || typeof quota !== 'object') return [];
    const remainingFraction = number(quota.remainingFraction ?? quota.remaining_fraction ?? quota.remaining);
    const displayName = String(model.displayName || model.display_name || modelId);
    const effort = effortFor(modelId, displayName, model);
    const label = effort && !/\((?:low|medium|high)\)$/i.test(displayName) ? `${displayName} (${effort[0].toUpperCase()}${effort.slice(1)})` : displayName;
    return [window({
      key: modelId,
      label,
      group: quotaGroup(modelId, displayName),
      effort,
      remainingPercent: remainingFraction === undefined ? undefined : remainingFraction * 100,
      resetsAt: quota.resetTime ?? quota.reset_time ?? quota.resetsAt,
    })];
  }).sort((left, right) => left.group.localeCompare(right.group) || left.label.localeCompare(right.label));
}

function baseModelName(label) {
  return label.replace(/\s+\((?:Low|Medium|High|Thinking)\)$/i, '').trim();
}

function versionedGemini(base) {
  const match = /^Gemini\s+(\d+)\.(\d+)\s+(Flash|Pro)$/i.exec(base);
  if (!match) return undefined;
  return { version: Number(match[1]) * 100 + Number(match[2]), kind: match[3].toLowerCase() };
}

function quotaForModel(models, id) {
  const direct = models[id]?.quotaInfo ?? models[id]?.quota_info;
  if (direct) return direct;
  const stem = id.replace(/-(?:extra-)?(?:low|medium|high|tiered|agent)$/i, '');
  const match = Object.entries(models).find(([modelId]) => modelId.replace(/-(?:extra-)?(?:low|medium|high|tiered|agent)$/i, '') === stem);
  return match?.[1]?.quotaInfo ?? match?.[1]?.quota_info;
}

function currentGeminiGroups(groups) {
  const flash = [...groups.values()].filter((item) => item.versioned?.kind === 'flash').sort((left, right) => right.versioned.version - left.versioned.version).slice(0, 2);
  const pro = [...groups.values()].filter((item) => item.versioned?.kind === 'pro').sort((left, right) => right.versioned.version - left.versioned.version).slice(0, 1);
  return new Set([...flash, ...pro]);
}

export function parseAntigravityUsage(payload, catalog = []) {
  if (!Array.isArray(catalog) || catalog.length === 0) return parseRawAntigravityUsage(payload);
  const models = payload.models;
  if (!models || typeof models !== 'object' || Array.isArray(models)) return [];
  const groups = new Map();
  for (const definition of catalog) {
    const id = String(definition.id ?? definition.name ?? '');
    const display = String(definition.display_name ?? definition.displayName ?? definition.description ?? id);
    if (!id || !display) continue;
    const group = quotaGroup(id, display);
    const base = baseModelName(display);
    const identity = `${group}:${base}`;
    const entry = groups.get(identity) ?? { id: identity, base, group, definitions: [], quotas: [], efforts: new Set(), versioned: versionedGemini(base) };
    entry.definitions.push(id);
    const levels = definition.thinking?.levels;
    if (Array.isArray(levels)) for (const level of levels) if (['low', 'medium', 'high'].includes(String(level).toLowerCase())) entry.efforts.add(String(level).toLowerCase());
    const explicit = effortFor(id, display, definition);
    if (explicit) entry.efforts.add(explicit);
    const quota = quotaForModel(models, id);
    if (quota) entry.quotas.push(quota);
    groups.set(identity, entry);
  }
  const currentGemini = currentGeminiGroups(groups);
  return [...groups.values()].filter((entry) => entry.group === 'Claude/GPT' || currentGemini.has(entry)).map((entry) => {
    const remaining = entry.quotas.map((quota) => number(quota.remainingFraction ?? quota.remaining_fraction ?? quota.remaining)).filter((value) => value !== undefined);
    const reset = entry.quotas.map((quota) => quota.resetTime ?? quota.reset_time ?? quota.resetsAt).find(Boolean);
    const efforts = ['low', 'medium', 'high'].filter((value) => entry.efforts.has(value));
    return window({
      key: entry.id,
      label: entry.base,
      group: entry.group,
      efforts,
      remainingPercent: remaining.length > 0 ? Math.min(...remaining) * 100 : undefined,
      resetsAt: reset,
    });
  }).sort((left, right) => left.group.localeCompare(right.group) || left.label.localeCompare(right.label));
}

function managementUrl(cpa, path) {
  return `${cpa.url}${MANAGEMENT_PATH}${path}`;
}

function managementHeaders(cpa) {
  return { authorization: `Bearer ${cpa.managementKey}` };
}

async function cpaRequest(cpa, path, options) {
  return requestJson('cliproxyapi', managementUrl(cpa, path), {
    headers: managementHeaders(cpa),
    ...options,
  });
}

async function apiCall(cpa, account, request, options) {
  const response = await cpaRequest(cpa, '/api-call', {
    method: 'POST',
    body: { auth_index: account.authIndex, ...request },
    ...options,
  });
  const status = response.status_code ?? response.statusCode;
  if (typeof status !== 'number') throw new ProviderError(account.provider, 'CLIProxyAPI api-call response missing status_code');
  let payload = response.body;
  if (typeof payload === 'string') {
    try {
      payload = payload ? JSON.parse(payload) : {};
    } catch {
      throw new ProviderError(account.provider, `CLIProxyAPI api-call returned invalid JSON (${status})`);
    }
  }
  if (status < 200 || status >= 300) {
    const message = payload?.error?.message || payload?.message || payload?.error || `upstream request failed (${status})`;
    throw new ProviderError(account.provider, String(message));
  }
  return payload;
}

function googleHeaders(metadata) {
  return {
    authorization: 'Bearer $TOKEN$',
    'content-type': 'application/json',
    'user-agent': 'antigravity/1.11.5 darwin/arm64',
    'client-metadata': JSON.stringify(metadata),
  };
}

function projectFrom(account, assist) {
  return account.raw.project_id
    || account.raw.projectId
    || account.raw.metadata?.project_id
    || assist.cloudaicompanionProject?.id
    || assist.cloudaicompanionProject;
}

async function fetchAntigravityUsage(cpa, account, options) {
  const metadata = { ideType: 'ANTIGRAVITY' };
  const assist = await apiCall(cpa, account, {
    method: 'POST',
    url: GOOGLE_LOAD_ASSIST_URL,
    header: googleHeaders(metadata),
    data: JSON.stringify({ metadata }),
  }, options);
  const project = projectFrom(account, assist);
  if (typeof project !== 'string' || project === '') throw new ProviderError('antigravity', 'CLIProxyAPI credential has no Code Assist project');
  const payload = await apiCall(cpa, account, {
    method: 'POST',
    url: ANTIGRAVITY_MODELS_URL,
    header: googleHeaders(metadata),
    data: JSON.stringify({ project }),
  }, options);
  const catalog = await cpaRequest(cpa, '/model-definitions/antigravity', options);
  if (!Array.isArray(catalog.models)) throw new ProviderError('antigravity', 'CLIProxyAPI model catalog contained no models');
  const windows = parseAntigravityUsage(payload, catalog.models);
  if (windows.length === 0) throw new ProviderError('antigravity', 'fetchAvailableModels response contained no model quotas');
  return { windows, raw: payload };
}

async function fetchCodexUsage(cpa, account, options) {
  const accountId = codexAccountId(account);
  const payload = await apiCall(cpa, account, {
    method: 'GET',
    url: CODEX_USAGE_URL,
    header: { authorization: 'Bearer $TOKEN$', ...(accountId ? { 'Chatgpt-Account-Id': accountId } : {}) },
  }, options);
  const windows = parseCodexUsage(payload);
  if (windows.length === 0) throw new ProviderError('codex', 'WHAM response contained no quota windows');
  return { windows, raw: payload };
}

export async function discoverAccounts(cpa, options = {}) {
  return normalizeCpaAccounts(await cpaRequest(cpa, '/auth-files', options));
}

export async function fetchUsage(cpa, account, options = {}) {
  if (account.provider === 'codex') {
    const result = await fetchCodexUsage(cpa, account, options);
    return { provider: account.provider, accountId: account.id, accountLabel: account.label, fetchedAt: new Date().toISOString(), ...result };
  }
  if (account.provider === 'antigravity') {
    const result = await fetchAntigravityUsage(cpa, account, options);
    return { provider: account.provider, accountId: account.id, accountLabel: account.label, fetchedAt: new Date().toISOString(), ...result };
  }
  throw new UsageError(`provider quota unavailable through CLIProxyAPI: ${account.provider}`);
}

export { ANTIGRAVITY_MODELS_URL, CODEX_USAGE_URL, GOOGLE_LOAD_ASSIST_URL };
