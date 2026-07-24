# Orchestrator Routing with qota

How an orchestrator reads qota output to choose which CLI / account to dispatch work to.

## Commands

```bash
# Fresh snapshot, stdout
qota list --json

# Write to ~/.podium/usage.json (daemon default 60s interval)
qota poll

# One-shot file write
qota poll --once

# Filter to one provider
qota list --json --provider claude
qota poll --once --provider codex
```

## JSON Schema (version 1)

Top-level `UsageReport`:

| Field | Type | Description |
|-------|------|-------------|
| `version` | int | Schema version, currently 1 |
| `generatedAt` | string | RFC 3339 ISO timestamp of report generation |
| `accounts` | array | `AccountSnapshot` objects |
| `errors` | array | `ReportError` objects |

`AccountSnapshot`:

| Field | Type | Description |
|-------|------|-------------|
| `provider` | string | `"claude"`, `"codex"`, or `"antigravity"` |
| `accountId` | string | Opaque unique ID |
| `accountLabel` | string | Human-readable email or label |
| `fetchedAt` | string | RFC 3339 timestamp of data fetch |
| `windows` | array | `QuotaWindow` objects |

`QuotaWindow`:

| Field | Type | Description |
|-------|------|-------------|
| `key` | string | Window identifier (e.g. `"5h"`, `"7d"`, `"Gemini Models:gemini-weekly"`) |
| `label` | string | Human label (e.g. `"5 hour"`, `"Weekly Limit"`) |
| `group` | string? | Group name for antigravity quotas (e.g. `"Gemini Models"`) |
| `groupDescription` | string? | Subtitle for the group |
| `percentUsed` | float? | 0–100, may be absent if provider only reports remaining |
| `remainingPercent` | float? | 0–100, complement of percentUsed |
| `resetsAt` | string? | RFC 3339 timestamp of quota reset |
| `efforts` | array? | Effort tiers (antigravity only) |

## Decision Rule

For each provider, route to the account with the highest minimum remaining
across all its quota windows.  This ensures no single window is a bottleneck.

1. Collect accounts via `qota list --json` or read `~/.podium/usage.json`.
2. Filter out accounts where **every** window has `remainingPercent == 0` (or
   missing/null) AND `percentUsed >= 100`.
3. For remaining candidates, compute `minRemaining = min(windows[].remainingPercent // 0)`.
4. Select the account with the highest `minRemaining`.
5. If all accounts are exhausted for a provider, fall back to a different
   provider entirely (see Limitations below).

If choosing across providers (not just accounts within one), apply the same
rule across the full account list.

## Worked Example

### Data

Live qota output from 2026-07-24:

```
PROVIDER antigravity pr656d@gmail.com
  Gemini Models:gemini-weekly: used=3.8% remaining=96.2% reset=2026-07-29
  Gemini Models:gemini-5h: used=0.0% remaining=100.0% reset=2026-07-24
  Claude and GPT models:3p-weekly: used=100.0% remaining=0.0% reset=2026-07-27

PROVIDER antigravity prempatel40p@gmail.com
  Gemini Models:gemini-weekly: used=7.2% remaining=92.8% reset=2026-07-29
  Gemini Models:gemini-5h: used=3.4% remaining=96.6% reset=2026-07-24
  Claude and GPT models:3p-weekly: used=100.0% remaining=0.0% reset=2026-07-26

PROVIDER claude prempatel40p@gmail.com
  5h: used=0.0% remaining=100.0%
  7d: used=57.0% remaining=43.0% reset=2026-07-28

PROVIDER claude vedikagothwal35@gmail.com
  5h: used=75.0% remaining=25.0% reset=2026-07-24
  7d: used=44.0% remaining=56.0% reset=2026-07-24

PROVIDER codex prempatel40p@gmail.com
  7d: used=0.0% remaining=100.0% reset=2026-07-31
```

### Decision Calculation

| Account | minRemaining | exhausted? |
|---------|-------------|------------|
| codex prempatel40p@gmail.com | 100.0% | no |
| claude prempatel40p@gmail.com | 43.0% | no |
| antigravity pr656d@gmail.com | 0.0% | no (Gemini windows non-zero) |
| antigravity prempatel40p@gmail.com | 0.0% | no |
| claude vedikagothwal35@gmail.com | 25.0% | no |

Antigravity accounts have `minRemaining=0` because their `3p-weekly` window is
at 100% used / 0% remaining — but they are not fully exhausted (Gemini quota
remains).  The router picks **codex** (`minRemaining=100%`).

### jq Recipe

```bash
# docs/qota-router.sh — full script included in repo
qota list --json | jq '
  .accounts as $all |
  [$all[] | select([.windows[] | select((.remainingPercent // 0) > 0)] | length > 0)] |
  sort_by(-([.windows[] | .remainingPercent // 0] | min)) as $candidates |
  if ($candidates | length) == 0 then
    { decision: "all-exhausted", reason: "All accounts exhausted across all providers" }
  else
    $candidates[0] as $best |
    {
      decision: "route-to",
      provider: $best.provider,
      account: $best.accountLabel,
      accountId: $best.accountId,
      remaining: ([$best.windows[] | .remainingPercent // 0] | min),
      windows: [$best.windows[] | { key: .key, label: .label, remaining: .remainingPercent, resetsAt: .resetsAt }]
    }
  end
'
```

## Limitations

### Shared provider-level quotas

Antigravity uses a shared Google Cloud Project quota that walls ALL accounts
under the same project together.  When the "Claude and GPT models:3p-weekly"
bucket hits 100%, both antigravity accounts are blocked for Claude/GPT models
simultaneously — switching accounts within the same provider does not help.
qota reports this correctly (both accounts show `remainingPercent: 0` for that
window), but the router **must** handle the case where a provider's entire
account pool is exhausted and route to a different provider.

### Claude 5h window has no reset field

Claude's `5h` window sometimes omits `resetsAt`.  The router treats missing
fields as "unknown" — it cannot schedule work around a future reset for that
window.

### stale data

`qota poll` snapshots are only as fresh as their last poll interval.  A router
reading `~/.podium/usage.json` should check `generatedAt` against current time
and discard data older than one poll interval (default 60s, configurable via
`--interval`).
