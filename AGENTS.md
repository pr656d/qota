# QOTA — agent guidelines

Rust CLI (edition 2024, binary at `rust/main.rs`). Built with Ratatui + crossterm, quota transport via CLIProxyAPI sidecar.

## Toolchain

```sh
cargo fmt --check
cargo test
cargo clippy -- -D warnings
cargo build --release
```

Use `cargo check` for quick compile validation.

## README

Keep product-focused. Installation section must stay accurate — update if publish path changes (releases, Homebrew, cargo install). Do not add tangential content.

## Never commit

- secrets, credentials, tokens, management keys
- personal account data or machine-specific paths (`~/.qota/`, `~/.podium/`, OAuth artifacts)
- generated graphify artifacts (`graphify-out/`)

Run `git diff --check` before final review.

## Graphify

Use `graphify query`, `graphify path`, `graphify explain` for codebase questions. After code changes, run `graphify update .`. Generated dirt under `graphify-out/` must stay unstaged.

## Worktree isolation

This is a crew worktree — never commit or push. Never publish, create releases, or modify GitHub settings (secrets, actions, collaborators) without explicit authorization.
