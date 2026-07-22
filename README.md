# podium-usage

Standalone quota tracker for Claude, Codex, Gemini, Antigravity accounts. Reads OAuth credentials directly, calls provider usage services, never starts or shells out to provider CLIs.

Built as an auth/usage companion to [ccusage](https://github.com/ryoppippi/ccusage): ccusage remains best for local token and cost history; `podium-usage` records current subscription quota snapshots for automation.

## Install

```sh
npm install --global podium-usage
```

Requires Node.js 20+.

## Commands

```sh
podium-usage list
podium-usage list --json
podium-usage poll --interval 60
podium-usage poll --interval 60 --background
podium-usage poll --once --json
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
- Gemini: `~/.gemini/oauth_creds.json`
- Antigravity: `~/.gemini/antigravity-cli/antigravity-oauth-token`
- OpenCode: `~/.local/share/opencode/auth.json`

Environment tokens work without any credential file:

```sh
export PODIUM_CLAUDE_TOKEN='...'
export PODIUM_CODEX_TOKEN='...'
export PODIUM_GEMINI_TOKEN='...'
export PODIUM_ANTIGRAVITY_TOKEN='...'
```

Provider CLIs are not required. OAuth access must be valid; expired/revoked credentials produce account-level errors without preventing other accounts from being reported.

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
    },
    {
      "id": "gemini",
      "label": "Gemini",
      "provider": "gemini",
      "credentialsPath": "/Users/name/.gemini/oauth_creds.json"
    }
  ]
}
```

Use `--provider claude`, `--provider codex`, `--provider gemini`, `--provider antigravity`, or `--provider opencode` to filter.

### Antigravity

Antigravity account discovery reads `~/.gemini/antigravity-cli/antigravity-oauth-token`; `PODIUM_ANTIGRAVITY_TOKEN` or `AGY_ACCESS_TOKEN` override it. Direct Google Code Assist calls obtain `cloudaicompanionProject` through `loadCodeAssist`, then poll `retrieveUserQuotaSummary` for grouped 5-hour and weekly quota buckets. No `agy` binary starts.

Set `project` when a custom auth flow cannot return the Code Assist project:

```json
{
  "id": "work-agy",
  "provider": "antigravity",
  "credentialsPath": "/Users/name/.gemini/antigravity-cli/antigravity-oauth-token",
  "project": "cloudaicompanion-project-id"
}
```

### OpenCode

OpenCode stores underlying provider credentials at `~/.local/share/opencode/auth.json`, but OpenCode is not one subscription: it routes requests to many providers with separate quotas. It has no provider-level account quota endpoint. `--provider opencode` reports this explicit gap in `errors`; query configured underlying providers directly. No OpenCode CLI process starts.

## Provider contracts

Provider subscription usage APIs are authenticated services, not stable public SDK APIs. Default endpoints mirror current ccusage-compatible OAuth usage flows:

- Claude: `https://api.anthropic.com/api/oauth/usage`
- Codex: `https://chatgpt.com/backend-api/wham/usage`
- Gemini: `https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels`
- Antigravity: `https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist`, then `https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary`

An account may set `endpoint` in `accounts.json` to use a provider contract update or a test endpoint. Gemini returns model quota metadata where supplied by the active plan; accounts with no returned quota window remain successful with an empty `windows` array.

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
