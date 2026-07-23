<div align="center">

# QOTA

<samp>Local quota dashboard</samp>

**Qota reads AI quota from provider backends running locally on your machine.**
**Nothing is fetched until you add a provider and sign in.**

Live quota windows for Claude, Codex, and Antigravity. Multiple accounts per provider.
No provider CLI, no API key, no Node.js. Just OAuth and a local sidecar.

<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
<img alt="Rust" src="https://img.shields.io/badge/rust-stable-orange?logo=rust">
<img alt="TUI: Ratatui" src="https://img.shields.io/badge/TUI-Ratatui-1abc9c">
<img alt="Platforms" src="https://img.shields.io/badge/macOS%20%7C%20Linux%20%7C%20Windows-lightgrey">

<img src="docs/dashboard.png" alt="qota dashboard: accounts rail, provider quota groups with usage bars, and a live status panel" width="100%">

</div>

---

## Why qota

You have a Claude subscription, a ChatGPT subscription, two Antigravity accounts, and a
teammate's spare seat. Every one of them has a different rolling window, a different reset
clock, and a status page buried in a different web app.

qota answers the questions you actually ask before you start work:

| Question | qota answers it with |
|---|---|
| *Which account still has headroom right now?* | Accounts rail, sorted by provider, live dot per account |
| *Am I about to burn my weekly limit?* | `HEALTHY` / `CRITICAL` states with used vs. remaining bars |
| *When do I get my quota back?* | Local reset times — `Resets Wed, 6:45 AM`, not a UTC timestamp |
| *Did an account silently break?* | `ATTENTION` panel — failed accounts surface, healthy ones stay visible |
| *Can a script decide this for me?* | `qota list --json`, `qota poll` — stable versioned report |

### Where it fits

- **Before a long session** — check the 5-hour and weekly windows so you don't stall halfway through.
- **Multi-account juggling** — two Antigravity accounts, two Claude accounts, one Codex, all in one rail.
- **Dispatch routing** — feed `usage.json` to an orchestrator so work goes to whichever account is not exhausted.
- **Status bars and cron** — `qota poll --interval 60 --background` keeps `~/.podium/usage.json` fresh for anything that reads it.
- **Shared machines** — see per-account state without logging into three provider dashboards.

---

## The dashboard

Run `qota` with no arguments. That's the whole interface.

**Left rail — accounts.** Grouped by provider, each with a live/partial/error dot.
`+ Add account` sits at the bottom and takes you straight into OAuth.

**Center — quota groups.** Provider-defined groups, rendered as the provider reports them:
Gemini Models, Claude and GPT models, and each window inside them with used %, remaining %,
a usage bar, and the local reset time.

**Right — status.** Live account count per provider, plus an `ATTENTION` list that stays at
`0` until something actually needs you. `Last refreshed` sits under it.

### Keys

```text
r          Refresh live quotas
n  /  +    Add or re-authenticate an account
Tab        Cycle panel focus
↑ ↓        Move selection
PgUp/PgDn  Scroll
?          Help overlay
q          Quit
```

Mouse works in interactive terminals: click an account in the rail or a provider tab to
select it, click footer actions for refresh / setup / help / quit, wheel to move selection
or scroll compact layouts. The layout adapts down to short and narrow terminals.

---

## Install

### Recommended public install

The intended public path is a signed, prebuilt native binary from GitHub Releases, then:

```sh
qota setup
qota
```

Release binaries, Homebrew distribution, and package-manager metadata are **not published
yet**. Until then, use the source-build path below. Rust projects such as
[bat](https://github.com/sharkdp/bat#installation) follow this same shape: prebuilt binaries
for users, Cargo source installation as a fallback.

### Source build, available now

Source builds require stable Rust and Cargo. Check first:

```sh
cargo --version
```

If `cargo` is missing on macOS or Linux, install Rust with
[rustup](https://rust-lang.org/tools/install/), then load Cargo into this shell:

```sh
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
```

From this checkout:

```sh
cargo build --release
./target/release/qota setup
```

`setup` opens a full-screen provider picker. Select Claude, Codex, Antigravity, or any
combination, then press Enter. Only then does qota start provider OAuth in the browser.

After OAuth succeeds:

```sh
./target/release/qota
```

To install this source build into Cargo's bin directory:

```sh
cargo install --path . --locked
qota setup
qota
```

Cargo installs the binary to its configured bin directory, commonly `~/.cargo/bin`. Add that
directory to `PATH` if `qota` is not found.

### What you need

- a qota binary (release asset, or a source build as above);
- an interactive terminal for the dashboard and setup;
- internet access plus a browser for provider OAuth and the first-run sidecar download;
- a Claude, Codex, and/or Antigravity account.

You do **not** need Node.js, a provider CLI, an API key, or (with a release binary) Rust and
Cargo. qota downloads and verifies its local sidecar during setup.

---

## Commands

Interactive:

```sh
qota            # dashboard
qota setup      # provider picker, then OAuth
```

Automation:

```sh
qota list
qota list --json
qota list --provider claude
qota list --provider codex
qota list --provider antigravity
qota poll --interval 60
qota poll --once --json
qota poll --interval 60 --background
```

`list --json` writes one versioned report to stdout. `poll` atomically writes the same report
to `~/.podium/usage.json`.

For scripts, choose OAuth providers explicitly instead of opening the picker:

```sh
qota setup --providers claude
qota setup --providers codex
qota setup --providers antigravity
qota setup --providers claude,codex,antigravity
```

Set `QOTA_CPA_BIN` to an existing CLIProxyAPI executable to skip its download.

---

## How it works

qota does not shell out to provider CLIs and does not want your API keys. It talks to a local
[**CLIProxyAPI**](https://github.com/router-for-me/CLIProxyAPI) sidecar, which holds the
account OAuth credentials and exposes each provider's own usage endpoint. qota reads those
endpoints, normalizes the result into one report shape, and renders it.

```text
provider OAuth  ─▶  CLIProxyAPI (local sidecar)  ─▶  qota  ─▶  TUI  +  usage.json
```

During setup qota downloads CLIProxyAPI, shows transfer progress, verifies the published
SHA-256 checksum, then extracts it. Rerunning setup preserves the local management key and
supports add / re-auth flows.

OAuth pages are owned by each provider, so their appearance differs. qota controls provider
selection and confirmation before opening a browser; it does not imitate provider login
pages. During OAuth, qota stays in the TUI, shows safe provider status, and accepts masked
typed replies for any CLIProxyAPI prompt.

---

## Providers

### Claude

Subscription usage for the selected local OAuth account: the rolling 5-hour and 7-day
windows, plus model-specific weekly windows when the provider supplies them.

### Codex

ChatGPT WHAM usage through the selected local OAuth account. Every rolling window the
provider returns is rendered, including 5-hour and 7-day windows when supplied.

### Antigravity

Antigravity's native quota summary — provider-defined shared pools: Gemini weekly and
five-hour limits, plus Claude/GPT weekly limits. Disabled buckets, such as a Claude/GPT
five-hour limit that does not apply while weekly quota is exhausted, are omitted.

qota shows the group and window returned by Antigravity, not copied per-model values from
model discovery. Remaining percentage and reset time come from this summary; used percentage
is its direct complement.

Values reflect the CLIProxyAPI OAuth account and project qota is authenticated to. If a number
differs from Antigravity's own `/usage` panel, confirm both point at the same account and Code
Assist project.

---

## JSON report

Every account fails independently. Invalid credentials, network failures, and malformed
provider responses land in `errors`; healthy accounts stay in `accounts`.

```json
{
  "version": 1,
  "generatedAt": "2026-07-23T12:00:00.000Z",
  "accounts": [
    {
      "provider": "antigravity",
      "accountId": "account-1",
      "accountLabel": "personal@example.com",
      "fetchedAt": "2026-07-23T12:00:00.000Z",
      "windows": [
        {
          "key": "Gemini Models:gemini-weekly",
          "label": "Weekly Limit",
          "group": "Gemini Models",
          "groupDescription": "Models within this group: Gemini Flash, Gemini Pro",
          "percentUsed": 1.92,
          "remainingPercent": 98.08,
          "resetsAt": "2026-07-23T18:00:00.000Z"
        }
      ]
    }
  ],
  "errors": []
}
```

---

## Privacy and local data

qota stores its local sidecar configuration and OAuth files under `~/.qota/` with private
permissions. It never prints provider tokens, management keys, credential files, or raw
provider responses. Nothing leaves the machine except the provider calls the sidecar makes on
your behalf.

---

## Distribution plan

Before public release, qota should publish checksum-verified archives for macOS Apple
Silicon, macOS Intel, Linux x86_64, Linux ARM64, and Windows x86_64. GitHub Release assets
become the canonical install source. Homebrew and `cargo install qota --locked` follow after
the release workflow and registry package exist.

---

## Development

```sh
cargo fmt --check
cargo test
cargo clippy -- -D warnings
cargo build --release
graphify update .
```

Built with [Ratatui](https://ratatui.rs) and [crossterm](https://github.com/crossterm-rs/crossterm).
Quota transport by [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI).

## License

[MIT](LICENSE)
