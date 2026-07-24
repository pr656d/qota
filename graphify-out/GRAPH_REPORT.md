# Graph Report - .  (2026-07-24)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 253 nodes · 970 edges · 9 communities (8 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `deebc443`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Login and File IO|Login and File IO]]
- [[_COMMUNITY_Terminal Dashboard UI|Terminal Dashboard UI]]
- [[_COMMUNITY_Provider Quota Models|Provider Quota Models]]
- [[_COMMUNITY_Dashboard Layout|Dashboard Layout]]
- [[_COMMUNITY_Usage API Client|Usage API Client]]
- [[_COMMUNITY_Project Overview Docs|Project Overview Docs]]
- [[_COMMUNITY_Routing Spec|Routing Spec]]
- [[_COMMUNITY_Provider Setup Picker|Provider Setup Picker]]
- [[_COMMUNITY_Router Script|Router Script]]

## God Nodes (most connected - your core abstractions)
1. `App` - 29 edges
2. `run_dashboard()` - 22 edges
3. `color()` - 20 edges
4. `c_meta()` - 19 edges
5. `CpaConfig` - 17 edges
6. `setup_tui()` - 16 edges
7. `rgb()` - 16 edges
8. `draw_quota_card()` - 16 edges
9. `draw_status()` - 16 edges
10. `draw_dashboard()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `Cli` --references--> `Option`  [EXTRACTED]
  rust/main.rs →   _Bridges community 0 → community 2_
- `api_call()` --references--> `Option`  [EXTRACTED]
  rust/main.rs →   _Bridges community 2 → community 4_
- `App` --references--> `Option`  [EXTRACTED]
  rust/main.rs →   _Bridges community 2 → community 3_
- `DownloadProgress` --references--> `Option`  [EXTRACTED]
  rust/main.rs →   _Bridges community 2 → community 1_
- `select_providers_tui()` --references--> `Option`  [EXTRACTED]
  rust/main.rs →   _Bridges community 2 → community 7_

## Import Cycles
- None detected.

## Communities (9 total, 1 thin omitted)

### Community 0 - "Login and File IO"
Cohesion: 0.10
Nodes (53): AppTerminal, Child, ChildStdin, F, Path, PathBuf, R, Receiver (+45 more)

### Community 1 - "Terminal Dashboard UI"
Cohesion: 0.12
Nodes (46): B, Line, badge(), c_accent(), c_bright(), c_dim(), c_err(), c_faint() (+38 more)

### Community 2 - "Provider Quota Models"
Cohesion: 0.10
Nodes (41): Into, Option, account_header_line(), AccountSnapshot, antigravity_card_groups(), band_label(), bytes(), checksum() (+33 more)

### Community 3 - "Dashboard Layout"
Cohesion: 0.13
Nodes (34): Frame, Rect, App, centered_rect(), completion_screen_explains_dashboard_return_countdown(), dashboard_renders_report(), dashboard_shows_loading_before_usage_arrives(), DashboardMouseAction (+26 more)

### Community 4 - "Usage API Client"
Cohesion: 0.20
Nodes (25): Instant, RequestBuilder, Account, api_call(), bad_credentials_network_and_malformed_accounts_are_isolated(), client(), collect_usage(), countdown_seconds() (+17 more)

### Community 5 - "Project Overview Docs"
Cohesion: 0.10
Nodes (19): Antigravity, Claude, Codex, Commands, Development, Distribution plan, How it works, Install (+11 more)

### Community 6 - "Routing Spec"
Cohesion: 0.15
Nodes (12): Claude 5h window has no reset field, Commands, Data, Decision Calculation, Decision Rule, jq Recipe, JSON Schema (version 1), Limitations (+4 more)

### Community 7 - "Provider Setup Picker"
Cohesion: 0.36
Nodes (7): MouseEvent, draw_setup_select(), handle_setup_mouse(), mouse_click_toggles_setup_provider(), select_providers_tui(), setup_picker_is_vertical_and_accepts_both_arrow_directions(), SetupSelection

## Knowledge Gaps
- **25 isolated node(s):** `qota-router.sh script`, `Where it fits`, `Keys`, `Recommended public install`, `Source build, available now` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `spawn_login()` connect `Login and File IO` to `Terminal Dashboard UI`, `Provider Quota Models`, `Dashboard Layout`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `run_dashboard()` connect `Login and File IO` to `Terminal Dashboard UI`, `Provider Quota Models`, `Dashboard Layout`, `Usage API Client`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Why does `App` connect `Dashboard Layout` to `Login and File IO`, `Terminal Dashboard UI`, `Provider Quota Models`, `Usage API Client`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **What connects `qota-router.sh script`, `Where it fits`, `Keys` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Login and File IO` be split into smaller, more focused modules?**
  _Cohesion score 0.09724238026124818 - nodes in this community are weakly interconnected._
- **Should `Terminal Dashboard UI` be split into smaller, more focused modules?**
  _Cohesion score 0.11989795918367346 - nodes in this community are weakly interconnected._
- **Should `Provider Quota Models` be split into smaller, more focused modules?**
  _Cohesion score 0.10452961672473868 - nodes in this community are weakly interconnected._