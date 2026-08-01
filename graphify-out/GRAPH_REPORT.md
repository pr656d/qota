# Graph Report - .  (2026-08-01)

## Corpus Check
- 8 files · ~38,987 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 269 nodes · 1041 edges · 15 communities (12 shown, 3 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_TUI Rendering & Layout Styling|TUI Rendering & Layout Styling]]
- [[_COMMUNITY_Network & HTTP Transport Utilities|Network & HTTP Transport Utilities]]
- [[_COMMUNITY_Account Data Models & Quota Snapshots|Account Data Models & Quota Snapshots]]
- [[_COMMUNITY_App Terminal Event Loop & Navigation|App Terminal Event Loop & Navigation]]
- [[_COMMUNITY_CLI Command Dispatch & Entrypoint|CLI Command Dispatch & Entrypoint]]
- [[_COMMUNITY_TUI Account Header & Status Lines|TUI Account Header & Status Lines]]
- [[_COMMUNITY_Orchestration & Quota Decision Routing|Orchestration & Quota Decision Routing]]
- [[_COMMUNITY_Mouse Event Handling & Setup Picker|Mouse Event Handling & Setup Picker]]
- [[_COMMUNITY_QOTA Architecture & Overview Documentation|QOTA Architecture & Overview Documentation]]
- [[_COMMUNITY_OAuth Sidecar Process Transport|OAuth Sidecar Process Transport]]
- [[_COMMUNITY_CI Release Workflow & Packaging|CI Release Workflow & Packaging]]
- [[_COMMUNITY_Agent Guidelines & Safety Rules|Agent Guidelines & Safety Rules]]
- [[_COMMUNITY_Homebrew Package Formula|Homebrew Package Formula]]
- [[_COMMUNITY_QOTA Router Script Entrypoint|QOTA Router Script Entrypoint]]
- [[_COMMUNITY_JSON Schema & JQ Parsing Recipes|JSON Schema & JQ Parsing Recipes]]

## God Nodes (most connected - your core abstractions)
1. `App` - 30 edges
2. `run_dashboard()` - 24 edges
3. `color()` - 20 edges
4. `c_meta()` - 19 edges
5. `CpaConfig` - 18 edges
6. `draw_dashboard()` - 18 edges
7. `client()` - 17 edges
8. `setup_tui()` - 16 edges
9. `rgb()` - 16 edges
10. `draw_quota_card()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `QOTA TUI Terminal Dashboard Screenshot` --references--> `QOTA Dashboard & CLI Overview`  [EXTRACTED]
  docs/dashboard.png → README.md
- `QOTA Brand Wordmark Vector Logo` --references--> `QOTA Dashboard & CLI Overview`  [EXTRACTED]
  docs/wordmark.svg → README.md
- `Release Build Workflow Job` --references--> `Installation Methods`  [EXTRACTED]
  .github/workflows/release.yml → README.md
- `Publish to Crates.io Job` --references--> `Installation Methods`  [EXTRACTED]
  .github/workflows/release.yml → README.md
- `QOTA Agent Skill Specification` --references--> `QOTA Dashboard & CLI Overview`  [EXTRACTED]
  skills/qota/SKILL.md → README.md

## Import Cycles
- None detected.

## Communities (15 total, 3 thin omitted)

### Community 0 - "TUI Rendering & Layout Styling"
Cohesion: 0.13
Nodes (52): Frame, Rect, band_label(), c_accent(), c_bright(), c_dim(), c_err(), c_faint() (+44 more)

### Community 1 - "Network & HTTP Transport Utilities"
Cohesion: 0.15
Nodes (43): F, Path, PathBuf, RequestBuilder, Response, Result, check_health(), client() (+35 more)

### Community 2 - "Account Data Models & Quota Snapshots"
Cohesion: 0.13
Nodes (38): Into, Option, Account, AccountSnapshot, antigravity_card_groups(), api_call(), bad_credentials_network_and_malformed_accounts_are_isolated(), checksum() (+30 more)

### Community 3 - "App Terminal Event Loop & Navigation"
Cohesion: 0.14
Nodes (27): AppTerminal, Instant, App, apply_usage_load(), clamp(), countdown_seconds(), dashboard(), DashboardMouseAction (+19 more)

### Community 4 - "CLI Command Dispatch & Entrypoint"
Cohesion: 0.09
Nodes (27): B, bytes(), Cli, Commands, DownloadProgress, draw_setup_progress(), fmt_pct(), formats_human_health_report() (+19 more)

### Community 5 - "TUI Account Header & Status Lines"
Cohesion: 0.18
Nodes (21): Line, account_header_line(), badge(), codex_compact_lines(), codex_explanation(), codex_window_title(), draw_antigravity_cards(), draw_codex_cards() (+13 more)

### Community 6 - "Orchestration & Quota Decision Routing"
Cohesion: 0.15
Nodes (12): Claude 5h window has no reset field, Commands, Data, Decision Calculation, Decision Rule, jq Recipe, JSON Schema (version 1), Limitations (+4 more)

### Community 7 - "Mouse Event Handling & Setup Picker"
Cohesion: 0.27
Nodes (8): MouseEvent, handle_setup_mouse(), mouse_click_toggles_setup_provider(), select_providers_tui(), selection_from_providers(), setup_picker_is_vertical_and_accepts_both_arrow_directions(), setup_provider_at(), SetupSelection

### Community 8 - "QOTA Architecture & Overview Documentation"
Cohesion: 0.29
Nodes (7): QOTA TUI Terminal Dashboard Screenshot, QOTA Brand Wordmark Vector Logo, CLIProxyAPI Sidecar Architecture, Provider Quota Window Definitions, QOTA Dashboard & CLI Overview, QOTA Agent Skill Specification, Safe Non-Interactive Quota Query Commands

### Community 9 - "OAuth Sidecar Process Transport"
Cohesion: 0.33
Nodes (6): Child, ChildStdin, R, Receiver, forward_oauth_lines(), spawn_login()

### Community 10 - "CI Release Workflow & Packaging"
Cohesion: 0.50
Nodes (4): Release Build Workflow Job, Multi-Platform Build Matrix, Publish to Crates.io Job, Installation Methods

### Community 11 - "Agent Guidelines & Safety Rules"
Cohesion: 0.67
Nodes (3): QOTA Agent Guidelines, Toolchain Verification Commands, Worktree Isolation Rules

## Knowledge Gaps
- **19 isolated node(s):** `qota-router.sh script`, `Commands`, `JSON Schema (version 1)`, `Decision Rule`, `Data` (+14 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `run_dashboard()` connect `App Terminal Event Loop & Navigation` to `TUI Rendering & Layout Styling`, `Network & HTTP Transport Utilities`, `Account Data Models & Quota Snapshots`, `CLI Command Dispatch & Entrypoint`, `OAuth Sidecar Process Transport`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `spawn_login()` connect `OAuth Sidecar Process Transport` to `TUI Rendering & Layout Styling`, `Network & HTTP Transport Utilities`, `Account Data Models & Quota Snapshots`, `CLI Command Dispatch & Entrypoint`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._
- **Why does `App` connect `App Terminal Event Loop & Navigation` to `TUI Rendering & Layout Styling`, `Account Data Models & Quota Snapshots`, `CLI Command Dispatch & Entrypoint`, `TUI Account Header & Status Lines`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **What connects `qota-router.sh script`, `Commands`, `JSON Schema (version 1)` to the rest of the system?**
  _20 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `TUI Rendering & Layout Styling` be split into smaller, more focused modules?**
  _Cohesion score 0.12844702467343977 - nodes in this community are weakly interconnected._
- **Should `Network & HTTP Transport Utilities` be split into smaller, more focused modules?**
  _Cohesion score 0.14950166112956811 - nodes in this community are weakly interconnected._
- **Should `Account Data Models & Quota Snapshots` be split into smaller, more focused modules?**
  _Cohesion score 0.13205128205128205 - nodes in this community are weakly interconnected._