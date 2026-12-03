# Changelog

All notable changes to `dsh-rea-studio`. The external contract remains frozen at
`CONTRACT_VERSION=8`; v8.3 additions are optional fields and behaviour, recorded
here and in `docs/CONTRACT.md`.

## [0.2.2] - 2026-12-03

### Changed

- 对话持久化改为「元数据 + 每会话 NDJSON」（`state.json` v4 + `conversations/<id>.ndjson`，
  一轮一行）：追加只写新字节，只有压实/清空/迁移才原子重写整文件，`stats` 每轮全量重扫与
  10 MB 状态每轮重写不再发生。新增字节预算（200 轮/会话、50 会话、单轮 120k 字符、单会话
  4 MiB、状态 32 MiB），超长轮次截断并置 `StoredTurn.truncated`；v1–v3 首次加载自动迁移，
  损坏文件隔离为 `state.json.corrupt-*`。
- 会话句柄随会话释放：删除/清空会话或移除工作区时 `releaseAgent` 关闭对应 Harness handle；
  `liveAgents` 最多保留 8 个空闲句柄，超出按 `lastUsed` 关闭最久未用者。
- 统计改增量：`stats()` 从每轮重扫整份 session 日志（O(T·E)）改为按句柄游标只扫新增事件。
- 单回合只读一次对话：`answerTurn` 的 replay 与 workspace/stats 查询共用同一份视图（ALGO-09）。

### Fixed

- 导入不再整文件解码：64 MiB 拖入改为 32 KiB base64 切片直写目标文件，峰值从约 405 MB 降到
  单切片；端点增加单槽并发门（忙时 429 `JOB_LIMIT`），部分文件失败即删。
- `PATCH /chat/conversation` 拒绝没有任何合法字段的补丁（400 `INVALID_REQUEST`），不再静默
  返回 200 却改 `updatedAt`/切当前会话；`history.update` 对空补丁也变成纯读。
- `readJsonBody` 先用 `content-length` 拒绝超大请求，并在拼接后释放分片引用。
- SSE 泵尊重 `write()` 背压：返回 false 时等 `drain`/`close` 再发下一帧。

### Tests

- 全量 52 文件 / 418 例；覆盖率语句 68.99% / 分支 57.00% / 函数 61.70% / 行 71.61%。

## [0.2.1] - 2026-12-03

### Added

- 工具目录底部新增「可解析格式与能力」栏（v8.3）：13 行格式族（`core` / `provider` /
  `unsupported`）、每行可读格式与边界、7 个 provider 的就绪行（环境变量、配置来源、
  路径是否存在）。数据来自 `src/shared/formats.ts` + `src/shared/providers.ts`，页面、
  目标选择器与文档共用，不各自维护。
- provider 接线：Host 把 `REA_*`、`GHIDRA_INSTALL_DIR`、`JAVA_HOME` 与
  `<dataDir>/providers.json` 合并后注入 MCP 子进程与 CLI 作业子进程（`dsh-rea analyze` /
  `dsh-rea catalog` 同样生效）；文件里只接受绝对路径与已知键，
  相对路径/未知键被忽略。改文件后点「重启连接」即生效，不需要重启 DSH 会话；已配置
  路径下补装二进制无需重启（REA 每次调用重新探测）。
- 「最近任务」持久化：终态任务写入 `<dataDir>/jobs.json`（`version: 1`，`.tmp` + rename、
  单写队列、最多 20 条、每条结果文本最多 4000 字符），首次读取回填；重启前仍在运行的
  任务记为 `failed`（`INTERNAL`，message 含 `restarted`），不再静默消失。损坏文件移到
  `jobs.json.corrupt-<ms>` 后按空历史处理。
- `npm run locale:sync`：从 `src/client/locale.ts` 重新生成 `locale/en.json` / `locale/zh.json`，
  避免手改两份 JSON 漂移。

### Changed

- 工具目录的 `GET /rea/api/catalog` 响应增加 `capabilities`（格式表 + provider 就绪），
  既有 `generatedFor` / `families` 不变。
- 目标选择器的扩展名清单统一到 `shared/formats.ts`（新增 `.efi` `.o` `.dex` `.wasm`
  `.asar` `.ipa` `.zip`，不再保留 `index.ts` 里的第二份列表）；同时去掉 `.msi` / `.pcap`
  —— 格式表里没有对应行，选中后无从解释，`.jar` `.hex` `.js` `.asar` 改为按扩展名写入对应行。
- CLI 作业不再只继承「最小环境 + Ghidra/JDK」：`exec.ts` 的 `childEnvironment()` 现在合并
  `providerEnvironment()`，`dsh-rea analyze` 与 MCP 调用看到同一批 provider。
- 能力栏英文文案把「重启连接」改为 `Restart connection`，与英文界面的按钮名一致。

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
