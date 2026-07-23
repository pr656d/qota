# qota

Local quota dashboard for AI coding subscriptions.

Qota connects to Codex and Antigravity through a local [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) sidecar, then shows live quota windows in a terminal dashboard or a stable JSON interface. It works from account OAuth, not from installed provider CLIs.

## What users need

To run a published Qota binary:

- a supported Qota release binary for their operating system and CPU;
- an interactive terminal for dashboard and setup;
- internet access plus a browser for provider OAuth and first-run CLIProxyAPI download;
- a Codex and/or Antigravity account.

Users do **not** need Node.js, a provider CLI, an API key, Rust, or Cargo. Qota downloads and verifies its local CLIProxyAPI sidecar during setup.

## Install

### Recommended public install

The intended public path is a signed, prebuilt native binary from GitHub Releases, then:

```sh
qota setup
qota
```

Release binaries, Homebrew distribution, and package-manager metadata are not published yet. Until then, use the source-build path below. Rust projects such as [bat](https://github.com/sharkdp/bat#installation) follow this same shape: prebuilt/package-manager binaries for users, Cargo source installation as a fallback.

### Source build, available now

Source builds require stable Rust and Cargo. Check first:

```sh
cargo --version
```

If `cargo` is missing on macOS or Linux, install Rust with [rustup](https://rust-lang.org/tools/install/), then load Cargo into this shell:

```sh
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
```

From this checkout:

```sh
cargo build --release
./target/release/qota setup
```

`setup` opens a full-screen provider picker. Select Codex, Antigravity, or both, then press Enter. Only then does Qota start provider OAuth in the browser.

After OAuth succeeds:

```sh
./target/release/qota
```

This opens the full-screen dashboard. Press `q` to quit.

If this machine already has Qota configured, skip setup and test live data directly:

```sh
./target/release/qota list
./target/release/qota list --json
./target/release/qota poll --once --json
```

The final command also writes `~/.podium/usage.json`.

To install this source build into Cargo's bin directory:

```sh
cargo install --path . --locked
qota setup
qota
```

Cargo installs the binary to its configured bin directory, commonly `~/.cargo/bin`. Add that directory to `PATH` if `qota` is not found.

## Distribution plan

Before public release, Qota should publish checksum-verified archives for macOS Apple Silicon, macOS Intel, Linux x86_64, Linux ARM64, and Windows x86_64. GitHub Release assets become the canonical install source. Homebrew and `cargo install qota --locked` follow after the release workflow and registry package exist.

## Dashboard

Running `qota` with no command opens a Ratatui dashboard.

```text
r  Refresh live quotas
s  Set up, add, or re-authenticate accounts
q  Quit
```

The dashboard shows provider/account cards, local reset times, quota windows, Antigravity model groups and effort levels, plus per-account failures without hiding healthy accounts.

OAuth pages are owned by each provider, so their appearance differs. Qota controls provider selection and confirmation before opening a browser; it does not imitate provider login pages. During OAuth, Qota remains in the TUI, shows safe provider status, and accepts masked typed replies for any CLIProxyAPI prompt.

## Commands

Interactive:

```sh
qota
qota setup
```

Automation:

```sh
qota list
qota list --json
qota list --provider codex
qota list --provider antigravity
qota poll --interval 60
qota poll --once --json
qota poll --interval 60 --background
```

`list --json` writes one versioned report to stdout. `poll` atomically writes the same report to `~/.podium/usage.json`.

For scripts, choose OAuth providers explicitly instead of opening the picker:

```sh
qota setup --providers codex
qota setup --providers antigravity
qota setup --providers codex,antigravity
```

Set `QOTA_CPA_BIN` to an existing CLIProxyAPI executable to skip its download.

## Providers

### Codex

Qota requests ChatGPT WHAM usage through the selected local OAuth account. It renders every rolling window returned by the provider, including 5-hour and 7-day windows when supplied.

### Antigravity

Qota requests Google Code Assist quota and current model metadata through the selected local OAuth account. It renders the newest two Gemini Flash models, newest Gemini Pro model, low/medium/high effort levels when supplied, and the separate Claude/GPT quota pool.

Some provider model pools expose a reset time without a remaining-usage figure. Qota labels those rows `not reported`; routing an Antigravity CLI through the local proxy cannot add quota fields the provider does not return.

Qota displays the quota value reported for its CLIProxyAPI OAuth account and project. If Antigravity reports `100% remaining` after known use, confirm Qota is authenticated to the same active project as the Antigravity client. The provider endpoint may also return a coarse or stale remaining fraction; Qota does not invent consumption from it.

## Privacy and local data

Qota stores its local sidecar configuration and OAuth files under `~/.qota/` with private permissions. It does not print provider tokens, management keys, credential files, or raw provider responses.

During setup Qota downloads CLIProxyAPI, shows transfer progress, verifies the published SHA-256 checksum, then extracts it. Rerunning setup preserves the local management key and supports add/re-auth flows.

## JSON report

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

Accounts fail independently. Invalid credentials, network failures, and malformed provider responses enter `errors`; healthy accounts remain in `accounts`.

## Development

```sh
cargo fmt --check
cargo test
cargo clippy -- -D warnings
cargo build --release
graphify update .
```
