# quota-pulse

Standalone quota tracker for Claude, Codex, Antigravity accounts. Reads OAuth credentials directly, calls provider usage services, never starts or shells out to provider CLIs.

## Install

```sh
npm install --global quota-pulse
```

Requires Node.js 20+.

## Commands

```sh
quota-pulse list
quota-pulse list --json
quota-pulse poll --interval 60
quota-pulse poll --interval 60 --background
quota-pulse poll --once --json
```

`list --json` emits one stable document:

```json
{
  "version": 1,
  "generatedAt": "2026-07-22T12:00:00.000Z",
  "accounts": [
    {
      "provider": "claude",
      "accountId": "personal",
      "accountLabel": "Personal",
      "fetchedAt": "2026-07-22T12:00:00.000Z",
      "windows": [
        {
          "key": "five_hour",
          "label": "5 hour",
          "percentUsed": 32.5,
          "remainingPercent": 67.5,
          "resetsAt": "2026-07-22T18:00:00.000Z"
        }
      ]
    }
  ],
  "errors": []
}
```

`poll` writes same document with an atomic rename to `~/.podium/usage.json`. `--background` starts detached poll process. Prefer a user service manager for durable startup/restarts; command stays foreground by default for observability.

## Account discovery

Without configuration, existing credentials are discovered here:

- Claude: `~/.claude/.credentials.json`
- Codex: `~/.codex/auth.json`
- Antigravity: `~/.gemini/antigravity-cli/antigravity-oauth-token`

Environment tokens work without any credential file:

```sh
export PODIUM_CLAUDE_TOKEN='...'
export PODIUM_CODEX_TOKEN='...'
export PODIUM_ANTIGRAVITY_TOKEN='...'
```

Provider CLIs are not required. On macOS, discovery reads `Claude Code-credentials` plus Antigravity's `gemini` / `antigravity` Keychain item without printing either token. OAuth access must be valid; expired/revoked credentials produce account-level errors without preventing other accounts from being reported.

## Multiple accounts

Create `~/.podium/accounts.json`, or use `--config /path/to/accounts.json`:

```json
{
  "accounts": [
    {
      "id": "personal",
      "label": "Personal Claude",
      "provider": "claude",
      "credentialsPath": "/Users/name/.claude/.credentials.json"
    },
    {
      "id": "work",
      "label": "Work Codex",
      "provider": "codex",
      "credentialsPath": "/Users/name/.codex-work/auth.json"
    }
  ]
}
```

Use `--provider claude`, `--provider codex`, or `--provider antigravity` to filter.

### Antigravity

Antigravity account discovery reads the active macOS Keychain item (`gemini` / `antigravity`) first, then `~/.gemini/antigravity-cli/antigravity-oauth-token`; `PODIUM_ANTIGRAVITY_TOKEN` or `AGY_ACCESS_TOKEN` override both. Direct Google Code Assist calls poll `retrieveUserQuota` for model quota buckets. No `agy` binary starts. Reset times in human output use local machine time.

## Provider contracts

Provider subscription usage APIs are authenticated services, not stable public SDK APIs. Default endpoints use current OAuth usage flows:

- Claude: `https://api.anthropic.com/api/oauth/usage`
- Codex: `https://chatgpt.com/backend-api/wham/usage`
- Antigravity: `https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota`

An account may set `endpoint` in `accounts.json` to use a provider contract update or a test endpoint. Accounts with no returned quota window remain successful with an empty `windows` array.

No credentials, access tokens, or raw provider responses are written to `usage.json`.

## Development

```sh
npm test
npm run check
```

MCP surface deliberately deferred. Consumers should read versioned `~/.podium/usage.json`; an MCP server can expose same schema later without duplicating provider authentication logic.

## Release

```sh
npm publish --access public
```

Run from reviewed release commit with npm publish rights. Never publish credential files or `~/.podium/usage.json`.
