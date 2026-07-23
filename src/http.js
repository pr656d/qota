import { DEFAULT_TIMEOUT_MS } from './constants.js';
import { ProviderError } from './errors.js';

export async function requestJson(provider, url, { method = 'GET', headers = {}, body, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method,
      headers: {
        accept: 'application/json',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new ProviderError(provider, `invalid JSON response (${response.status})`);
    }
    if (!response.ok) {
      const message = json.error?.message || json.message || `request failed (${response.status})`;
      throw new ProviderError(provider, message);
    }
    return json;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error.name === 'AbortError') throw new ProviderError(provider, `request timed out after ${timeoutMs}ms`);
    throw new ProviderError(provider, error.message, { cause: error });
  } finally {
    clearTimeout(timeout);
  }
}
