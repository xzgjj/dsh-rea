# Changelog

All notable changes to `dsh-rea-studio`. The external contract remains frozen at
`CONTRACT_VERSION=8`; entries below record documentation, build and maintenance
changes that do not alter the plugin protocol.

## [0.2.0] - 2026-12-03

### Added

- `ask_user_question`: the agent can stop at a fork and ask before acting.
  Tool name, description, JSON Schema and answer shape are copied verbatim from
  `deepseek-harness` (`tool-ask-user` + `user-questions`); the workbench owns the
  pending table (`src/host/question-channel.ts`) with `question/requested` /
  `question/resolved` frames, first-claim-wins settlement and a 9-code closed
  error set kept separate from the 8 agent codes.
- `GET /rea/api/questions?conversation=` and `POST /rea/api/questions/respond`
  let the page pull pending frames and answer them; `bad-response` keeps the
  entry so a UI can retry, unknown ids return `not-pending`.
- `docs/ask-question-card.html`: the zero-dependency card that mirrors the
  composer (numbered options, recommended badge, custom row, pager, skip/submit).
- Questions are cancelled with the turn (`quarantine`), the agent (`disposeAgents`)
  and the plugin unload, so a tool call can never hang forever.
- Agent loop alignment with `deepseek-harness` (stage-17, S1–S4):
  - S1: a second send on the same conversation now **preempts** the streaming turn
    (abort → settle → serial gate) instead of returning 409 `CANCELED`; cancel is
    idempotent (`{canceled:false}` when idle); `turn/end` closes the UI process rows.
  - S2: failed, interrupted and timed-out turns persist their partial answer
    (`StoredTurn.state`/`reason`), and a reusable handle is only dropped when the
    Harness reports `disposed` — no more quarantine on every failure.
  - S3: capability profiles (`full` / `safe-chat` / `rea-readonly`) enforced by
    `tools.guard`, selected per turn via `ChatRequest.profile`.
  - S4: `dsh-rea loop <prompt> --url <loopback>` drives one turn over HTTP/SSE,
    prints text or NDJSON, exits 6 on turn failure and 3 when the workbench is
    unreachable; it never reads project files.
- `docs/AGENT-LOOP-PLAN.md`: research, harness anatomy, F1–F8 gap list and the
  S1–S4 plan with its test matrix.

### Changed

- `docs/CONTRACT.md` §3 gains the two question endpoints and a DTO subsection
  (§3.2); `CONTRACT_VERSION` stays 8 because no existing shape changed.
- Testing baseline is now 44 files / 327 cases.
- Stage-17 raises the baseline to 46 files / 350 cases; `docs/CLI.md` documents
  `loop`, capability profiles, exit code 6 and the revised frozen table.
- `RunEvent.turn` carries `reason` on `end`; `turn` frames settle running
  activity rows in the shared projection.

### Fixed

- The card's `跳过` (skip) used to clear the draft without recording that the
  question was skipped, so submit treated it as unanswered and bounced the user
  back to that question with `请先完成这道问题。` — on the last question it looked
  like the button did nothing. Drafts now carry `skipped`, submit accepts
  "answered or skipped", and re-answering a skipped question clears the mark.
  Regression: `test/question-card.test.ts` in `dsh-min-agent` runs the card's
  real script under a minimal DOM stub (4 cases).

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
