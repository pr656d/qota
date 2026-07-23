# qota

CLI quota reporter for CLIProxyAPI accounts. qota does not read provider tokens, invoke provider CLIs, or persist raw provider responses. CLIProxyAPI owns OAuth credentials; qota asks its local Management API for live quota data.

## Install

From this checkout:

```sh
npm install --global .
```

Or run source directly with `node bin/qota.js <command>`. Requires Node.js 20+. `qota setup` provisions [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI), local management authentication, and provider OAuth.

## Quick start

From project root:

```sh
node bin/qota.js setup
node bin/qota.js list
node bin/qota.js list --json
```

After global install, replace `node bin/qota.js` with `qota`.

## Setup

```sh
node bin/qota.js setup
```

Single interactive command:

- downloads current CLIProxyAPI release, verifies official SHA-256 checksum, stores executable under `~/.qota/cpa/`;
- creates local management secret in `~/.qota/config.json` with directory/file mode `0700`/`0600`;
- writes CPA loopback-only config plus private OAuth auth directory under `~/.qota/`;
- opens OAuth login for Codex, Antigravity;
- starts loopback-only CLIProxyAPI sidecar.

Select one provider explicitly:

```sh
node bin/qota.js setup --providers codex
node bin/qota.js setup --providers antigravity
```

OAuth browser consent remains required. qota never prints token or management secret. `QOTA_CPA_BIN` optionally selects existing CLIProxyAPI executable.

## Commands

```sh
node bin/qota.js list
node bin/qota.js list --json
node bin/qota.js list --provider antigravity
node bin/qota.js poll --interval 60
node bin/qota.js poll --once --json
node bin/qota.js poll --interval 60 --background
```

`list --json` returns one versioned document. `poll` atomically writes same document to `~/.podium/usage.json`.

## Provider behavior

qota discovers accounts through CLIProxyAPI `GET /v0/management/auth-files`. Accounts fail independently: invalid credentials, network failures, or malformed upstream responses enter `errors`; healthy accounts remain in `accounts`.

### Codex

For each Codex OAuth account, qota calls CLIProxyAPI `POST /v0/management/api-call`; CPA injects that account token into ChatGPT WHAM usage request. Output contains every rolling window returned by WHAM, including 5-hour and 7-day windows when available.

### Antigravity

For each Antigravity OAuth account, qota asks CPA to call Google Code Assist `loadCodeAssist`, then `fetchAvailableModels`. It combines returned quotas with CPA's current Antigravity model catalog. No stale model-ID list is hardcoded.

Output lists returned models with low, medium, or high effort where provider data supplies it. Gemini models render under `Gemini`; Claude and GPT models render under `Claude/GPT`. Both separate provider-side quota pools.

### Claude

CLIProxyAPI can store Claude OAuth accounts, but no documented Claude subscription-quota endpoint exists through Management API. qota marks Claude account errors instead of inventing quota figures. Codex and Antigravity continue reporting.

## JSON schema

```json
{
  "version": 1,
  "generatedAt": "2026-07-23T12:00:00.000Z",
  "accounts": [
    {
      "provider": "antigravity",
      "accountId": "a1b2c3",
      "accountLabel": "personal@example.com",
      "fetchedAt": "2026-07-23T12:00:00.000Z",
      "windows": [
        {
          "key": "Gemini:Gemini 3.6 Flash",
          "label": "Gemini 3.6 Flash",
          "group": "Gemini",
          "efforts": ["low", "medium", "high"],
          "percentUsed": 25,
          "remainingPercent": 75,
          "resetsAt": "2026-07-23T18:00:00.000Z"
        }
      ]
    }
  ],
  "errors": []
}
```

No management key, OAuth token, credential file, or raw provider response emitted.

## Development

```sh
npm test
npm run check
graphify update .
```

## Release

```sh
npm publish --access public
```

Publish reviewed source only. Never publish `~/.qota/config.json` or `~/.podium/usage.json`.
