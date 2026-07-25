# Public release readiness

Audit date: 2026-07-25. Scope: tracked repository content and public-release surfaces in this
checkout. This review does not publish, push, merge, or change repository visibility.

## Findings

### High — release supply chain unverified

Review areas: `Cargo.toml`, repository root release metadata, install documentation, release
automation, Homebrew formula/tap metadata, GitHub release assets.

Evidence: `Cargo.toml` declares package `qota`, version `0.2.0`, MIT license, and the
`pr656d/qota` repository. Targeted root review found no tracked release workflow, Homebrew
formula, or release-asset/checksum manifest. README documents Cargo, Homebrew tap, and GitHub
Release binary installation paths, but this checkout alone does not prove those channels exist
or work.

Action: create and review reproducible release automation; build supported platform archives;
generate checksums; verify GitHub asset names and Homebrew formula/tap installation from clean
machines.

Gate: do not make repository public until each supported install path succeeds against the
actual published artifact or registry/tap entry, with checksum verification recorded.

### Medium — tracked generated graph artifacts may disclose local metadata

Review areas: `graphify-out/.graphify_analysis.json`, `.graphify_labels.json`,
`.graphify_python`, `.graphify_root`, `GRAPH_REPORT.md`, `graph.html`, and `graph.json`.

Evidence: these generated artifacts are tracked. `.graphify_python` and `.graphify_root` are
machine/worktree metadata by purpose; rendered and JSON graph outputs can retain source paths
and repository-derived content.

Action: inspect every tracked graph artifact for absolute paths, usernames, local filesystem
details, and unintended source disclosure. Regenerate portable output or remove tracked output
only after reviewed evidence establishes it is safe; do not delete uncertain files.

Gate: explicit reviewer approval that retained generated artifacts contain no personal or
machine-specific metadata unsuitable for public distribution.

### Low — no obvious tracked secret-bearing filenames observed

Review areas: tracked filenames matching common credential, token, secret, OAuth, key, and
environment-file patterns; `.gitignore` local-data exclusions.

Evidence: targeted tracked-file review found no obvious credential or secret-bearing filenames.
`.gitignore` excludes `.qota/`, `.podium/`, `.remember/`, and local tooling paths. This is not
proof that repository content or Git history contains no secret.

Action: run an approved secret scanner against current tracked content and full reachable Git
history before publication. Review findings without printing secret values; rotate or revoke any
confirmed credential through its provider.

Gate: clean scanner result, or documented remediation and re-scan, reviewed by a release owner.

## Release plan

1. Freeze release commit. Run `cargo fmt --check`, `cargo test`, `cargo clippy -- -D warnings`,
   and `cargo build --release`.
2. Complete secret, generated-artifact, personal-metadata, and GitHub repository-settings review.
3. Build platform artifacts in clean environments. Publish only verified archives with checksums
   and release notes.
4. Publish and independently test the supported distribution channels: `cargo install qota`,
   `brew install pr656d/tap/qota`, and GitHub Release binaries.
5. On clean machines, run `qota setup` and `qota`; verify OAuth initiation, sidecar checksum
   verification, dashboard startup, and removal of test credentials afterward.
6. Obtain release-owner approval for every gate, then change repository visibility or publish
   artifacts in a separate authorized operation.

## Pre-publication gates

- Release automation, artifacts, checksums, and platform coverage reviewed.
- Cargo, Homebrew tap, and GitHub Release binary installs independently verified.
- Current content and reachable history pass approved secret review.
- Tracked graph artifacts and other generated output approved or safely handled.
- GitHub visibility, collaborators, issue/PR defaults, security policy, and release permissions reviewed.
- Clean-machine first-use flow verified without retaining OAuth credentials or local test data.
