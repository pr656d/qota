export class UsageError extends Error {
  constructor(message, { code = 'USAGE_ERROR', cause } = {}) {
    super(message, { cause });
    this.name = 'UsageError';
    this.code = code;
  }
}

export class ProviderError extends UsageError {
  constructor(provider, message, options = {}) {
    super(`${provider}: ${message}`, { code: 'PROVIDER_ERROR', ...options });
    this.name = 'ProviderError';
    this.provider = provider;
  }
}
