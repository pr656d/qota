#!/usr/bin/env bash
set -eo pipefail

QOTA_BIN="${QOTA_BIN:-./target/release/qota}"
hash jq 2>/dev/null || { echo "jq required" >&2; exit 1; }

REPORT=$("$QOTA_BIN" list --json 2>/dev/null)
test -n "$REPORT" -a "$REPORT" != "null" || { echo "No data from qota" >&2; exit 1; }

echo "=== QUOTA REPORT ==="
echo "$REPORT" | jq -r '.accounts[] | "PROVIDER \(.provider) \(.accountLabel)"'
echo "$REPORT" | jq -r '.accounts[] | .windows[] | "  \(.key): used=\(.percentUsed // "?")% remaining=\(.remainingPercent // "?")% reset=\(.resetsAt // "never")"'

echo ""
echo "=== NON-EXHAUSTED ACCOUNTS (any window with remaining > 0) ==="
echo "$REPORT" | jq -r '.accounts[] | select([.windows[] | select((.remainingPercent // 0) > 0)] | length > 0) | "\(.provider) \(.accountLabel) (\(.accountId))"'

echo ""
echo "=== ROUTING DECISION ==="
echo "$REPORT" | jq '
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