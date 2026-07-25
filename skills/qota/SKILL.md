---
name: qota
description: Query live AI coding subscription quota windows, accounts, and headroom using the non-interactive QOTA CLI.
---

# QOTA Agent Skill

This skill enables AI agents to check live usage limits, headroom, reset clocks, and account health across Claude, Codex, and Antigravity subscriptions via the `qota` CLI.

## Capability

- Query remaining percentage and percent used for provider rolling windows (e.g. 5-hour, 7-day, weekly limits).
- Inspect account-level health and errors across multi-account setups.
- Retrieve structured JSON reports for routing tasks or selecting accounts with available quota.

## Prerequisites

1. `qota` binary installed and accessible on `$PATH` (or built from source via `cargo install --path .`).
2. Interactive setup completed beforehand via `qota setup` (OAuth authentication completed per provider account).

> [!IMPORTANT]
> Agents must ONLY invoke non-interactive query commands (`qota list`, `qota poll`). Agents MUST NOT invoke interactive TUI commands (`qota`, `qota setup`) during automated tool execution.

## Installation & Skill Registration

To make this skill available to AI agents across common agent systems:

### Standard Skill Directory
Copy or symlink the `skills/qota` folder into your agent's skills location:

- **Claude Code / Antigravity / Agent CLI**: `~/.claude/skills/qota` or `~/.gemini/config/skills/qota`
- **Project-Level Agent Config**: `.agents/skills/qota` or `.claude/skills/qota`
- **OpenAI Codex CLI / OpenCode**: `~/.codex/skills/qota` or `~/.config/opencode/skills/qota`

```sh
# Example: Registering for local agent CLI
mkdir -p ~/.claude/skills
cp -r skills/qota ~/.claude/skills/
```

## Safe Quota-Query Commands

Always use non-interactive flags when querying `qota` from scripts or agent tools:

```sh
# Fetch live snapshot as JSON to stdout
qota list --json

# Filter snapshot by provider (claude, codex, or antigravity)
qota list --json --provider claude
qota list --json --provider codex
qota list --json --provider antigravity

# One-shot report write (updates ~/.podium/usage.json atomically)
qota poll --once --json
```

If a background daemon is already running (`qota poll --interval 60 --background`), agents can safely read `~/.podium/usage.json` directly.

## JSON Schema & Parsing Guidance

The `qota list --json` output follows schema `version: 1`:

```json
{
  "version": 1,
  "generatedAt": "2026-07-25T12:00:00.000Z",
  "accounts": [
    {
      "provider": "antigravity",
      "accountId": "account-1",
      "accountLabel": "user@example.com",
      "fetchedAt": "2026-07-25T12:00:00.000Z",
      "windows": [
        {
          "key": "Gemini Models:gemini-weekly",
          "label": "Weekly Limit",
          "group": "Gemini Models",
          "groupDescription": "Models within this group: Gemini Flash, Gemini Pro",
          "percentUsed": 1.92,
          "remainingPercent": 98.08,
          "resetsAt": "2026-07-25T18:00:00.000Z"
        }
      ]
    }
  ],
  "errors": [
    {
      "provider": "claude",
      "accountId": "account-2",
      "error": "OAuth token expired"
    }
  ]
}
```

### Key Fields

- `accounts[].provider`: `"claude"`, `"codex"`, or `"antigravity"`.
- `accounts[].accountLabel`: Human-readable label (e.g., email address).
- `accounts[].windows[].remainingPercent`: Remaining quota percentage (`0.0` to `100.0`).
- `accounts[].windows[].percentUsed`: Used quota percentage (`0.0` to `100.0`).
- `accounts[].windows[].resetsAt`: RFC 3339 timestamp of quota window reset (may be `null` for some provider windows).
- `errors[]`: Array of failed account queries. Healthy accounts still return in `accounts[]`.

### jq Parsing Recipes

Find account with maximum headroom for a provider:
```sh
qota list --json --provider claude | jq '
  .accounts
  | map({
      account: .accountLabel,
      minRemaining: ([.windows[].remainingPercent // 0] | min)
    })
  | sort_by(-.minRemaining)
  | first
'
```

Check if any account has errors:
```sh
qota list --json | jq '.errors'
```

## Provider & Window Semantics

- **Claude**: Returns rolling 5-hour and 7-day windows per account. Note: 5-hour windows may omit `resetsAt`.
- **Codex**: Returns ChatGPT WHAM rolling windows (5-hour, 7-day).
- **Antigravity**: Returns GCP project quota pools (Gemini weekly/5h, Claude/GPT 3p weekly). Multiple accounts on the same GCP project share quota limits.

## Failure Handling

- **Independent Account Errors**: Provider failures or expired tokens land in the `errors` array. Valid accounts remain populated in `accounts`. Always inspect both `accounts` and `errors`.
- **Stale Cache Verification**: When reading cached report files (e.g. `~/.podium/usage.json`), check `.generatedAt` against the current timestamp to verify freshness.
- **Missing Fields**: `resetsAt` or `remainingPercent` can be `null` depending on provider response structure. Use fallback defaults (e.g. `remainingPercent // 0`) when calculating limits.

## Privacy & Security Cautions

- **No Secrets Exposure**: Never print OAuth tokens, sidecar management keys, credential files, or raw proxy headers.
- **Redact Account Identifiers**: Treat `accountLabel` (emails) and `accountId` carefully in public logs or shared artifacts; redact or mask when required.
- **Machine Paths**: Store configuration under `~/.qota/` and `~/.podium/` with restricted user-only file permissions (`0700` / `0600`).

## Usage Examples

### Example 1: Agent checks quota before running long task
```sh
# Run non-interactive list command
qota list --json
```

### Example 2: Filtering quota for specific provider
```sh
# Query only Claude headroom
qota list --json --provider claude
```
