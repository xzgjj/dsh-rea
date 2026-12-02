# Changelog

All notable changes to `dsh-rea-studio`. The external contract remains frozen at
`CONTRACT_VERSION=8`; entries below record documentation, build and maintenance
changes that do not alter the plugin protocol.

## [0.1.0] - 2026-12-03

### Added

- Versioned design contract (`docs/CONTRACT.md`), architecture, handoff, testing
  and CLI documents are now tracked in the repository.
- `.github/workflows/ci.yml` runs the same `npm run ci` gate on Windows.
- `docs/ERRORS.md`: public entry, exception type, trigger and egress table.
- `docs/INTEGRATION-REPORT.md`: consolidated audit and non-breaking fix plan.
- `CHANGELOG.md` for upgrade and rollback decisions.

### Changed

- Analysis preparation (target, selector, runtime and explicit-engine checks) is
  now owned by `src/host/analysis.ts`; both `POST /rea/api/jobs` and
  `dsh-rea analyze` call `prepareJob`, so the two paths share one error order.
- CLI contract is frozen in `docs/CLI.md` §9: entry mode, exit codes 0–5,
  `--json` as a boolean flag, package-rooted `verify`, missing `Content-Type`
  compatibility and config precedence.
- Bundle verification is anchored to the installed package root, requires build
  outputs, checks source/build freshness, locale key parity and `files` entries.
- Build writes to `.lib-staging/` and swaps `lib/` only after all three esbuild
  passes succeed.
- `dsh-rea plan` follows a customized `mcpServerName`.
- Unknown CLI failures map to documented exit codes (2/3/4/5) instead of always
  exiting 2.
- `dsh-rea analyze` rejects extra positionals and maps probe failures to exit 3.
- `catalog --timeout` documentation now matches the 60 s implementation default.

### Fixed

- `rea_web_fetch` rejects IPv4-mapped IPv6, loopback/private IPv6, CGNAT,
  documentation ranges and private DNS answers before each fetch and redirect.
- Corrupt `state.json` is copied to `state.json.corrupt-<timestamp>.json` before
  an empty state replaces it; failed atomic writes clean their `.tmp` file.
- Explicit `provider=ghidra` requests return `ENGINE_MISSING` (503) when Ghidra
  is not configured instead of starting a job that cannot run.
- Dropped files reject oversized base64 before a second copy, strip Windows
  trailing dots/spaces and escape reserved device names.
- `withLiveRound` no longer mutates the stored trajectory view.
- SSE frame buffering uses a head index instead of repeated `shift()`.
- Agent disposal aborts in-flight runs; tool-call maps evict with the 50-entry
  trace window; child-process output decodes across chunk boundaries.
