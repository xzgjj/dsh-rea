# Stage-18 一致性与漂移核对

**目的**：三轮 review 之后，逐项核对「代码 ↔ 契约 ↔ CLI ↔ 测试 ↔ CHANGELOG ↔ HANDOFF」是否仍然
说同一件事。下面每条都给出可复算的证据，而不是复述结论。

## 1. 核对结果

| # | 断言 | 代码证据 | 文档证据 | 结论 |
|---|---|---|---|---|
| 1 | 契约版本仍是 8，v8.3 只做增补 | `src/shared/contract.ts` 的 `CONTRACT_VERSION = 8` | `CONTRACT.md` 首行、§3.3 标题均写“v8.3 增补，不改 CONTRACT_VERSION” | 一致 |
| 2 | `catalog.capabilities` 有两个字段 | `CatalogCapabilities { formats, providers }` | §3.3 的 DTO 示例只有这两键 | 一致 |
| 3 | provider 行有五个字段 | `CatalogProviderView { id, envVariable, value?, source?, installed }` | §3.3 同名字段；`CLI.md` §6 只引用变量名 | 一致 |
| 4 | 格式表 13 行 | `FORMAT_ROWS.length === 13` | `CONTRACT.md` v8.3 段“13 行格式能力表”；`CHANGELOG` 同 | 一致 |
| 5 | provider 7 个 | `PROVIDER_IDS` 7 项（ghidra/ida/jadx/apktool/adb/wabt/kuna） | `CONTRACT.md` §3.3、`CLI.md` §6 的变量表 | 一致 |
| 6 | 优先级「环境 > 文件 > 行配置」 | `resolveProviders()` 三段 `??` | `CONTRACT.md` §3.3、`CLI.md` §6 同句 | 一致 |
| 7 | provider 进 MCP 子进程 | `mcp-mount.ts` 的 `providerEnv` | `CONTRACT.md` v8.3 段 | 一致 |
| 8 | provider 进 CLI 作业子进程 | `exec.ts` `childEnvironment(config, extra)`；`cli/analyze.ts`、`cli/catalog.ts` 调用 | `CLI.md` §6“MCP 与 CLI 子进程”；`CHANGELOG` [0.2.1] Added | 本轮补齐（原文档只写 MCP） |
| 9 | 修改 `providers.json` 不需要重启 DSH 会话 | `index.ts` 每次 mount / catalog / job 重新解析 | `CLI.md` §6 生效时机、`HANDOFF` §0 | 一致 |
| 10 | 任务历史 v1、20 条、4000 字符 | `JOB_HISTORY_VERSION = 1`、`JOB_HISTORY_TEXT_CHARS = 4000`、`historyLimit` 20 | `CONTRACT.md` v8.3 段；`CLI.md` §6 `jobs.json` 行；`HANDOFF` §4 | 一致 |
| 11 | 重启前 running → failed（`INTERNAL`，含 `restarted`） | `jobs.ts` 的 `#restore()` | `CONTRACT.md` v8.3 段、E2E 27 | 一致 |
| 12 | 损坏文件隔离为 `jobs.json.corrupt-<ms>` | `jobs-store.ts` 的 `#quarantine()` | `CONTRACT.md`、`CHANGELOG`、`HANDOFF` | 一致 |
| 13 | 选择器扩展名 ⊆ 格式表 | `PICKER_EXTENSIONS`；`formats.test.ts` 不变式用例 | `CHANGELOG` Changed 段；`testing.md` §2 能力表条目 | 本轮修正（去掉 `.msi` / `.pcap`，补 `.jar` / `.hex` / `.js` / `.asar`） |
| 14 | 能力栏中英齐全且英文无中文 | `locale.test.ts` 两个用例 | `testing.md` §2 | 本轮修正（英文 `foot` 引用了中文按钮名） |
| 15 | 测试规模 50 文件 / 383 用例 | `npm run ci:fast` 实测 | `testing.md` §3、`HANDOFF` §0 与 §7 | 一致 |
| 16 | CI 闸门名称与顺序 | `package.json` 的 `ci` / `ci:fast` / `ci:typecheck` / `ci:test` / `ci:build` / `ci:verify` | `testing.md` §3、`HANDOFF` §7 | 一致 |
| 17 | E2E 27–29 对应三个新能力 | — | `testing.md` §4 三条，分别覆盖任务记忆、provider 接入、能力栏 | 一致 |
| 18 | HANDOFF 不再停留在 v8.1 | — | 标题 v8.3、计数 383、新增 provider / jobs / 副本位置 / 接手步骤 6–7 | 本轮更新（原为 v8.1、41 文件 / 279 例） |

## 2. 发现并修正的漂移

1. **文档只说“注入 MCP 子进程”**：实现最初也确实只覆盖 MCP，CLI 作业拿不到 provider。修代码的同时
   把 `CONTRACT.md`、`CLI.md`、`CHANGELOG`、`HANDOFF` 全部改成“MCP 与 CLI 子进程”，避免文档承诺
   CLI 可用、实际不可用。
2. **选择器与格式表不同步**：`.msi` / `.pcap` 能选但表里无说明；`asar` 只写 `app.asar`，选择器用的
   是 `.asar`。已统一并加不变式用例，`CHANGELOG` Changed 段记录。
3. **英文文案混中文**：`catalog.caps.foot` 让英文用户去点「重启连接」。改为 `Restart connection`，
   并加 CJK 扫描用例。
4. **HANDOFF 落后两个版本**：标题 v8.1、41 文件 / 279 用例、代码地图缺 `jobs-store.ts` /
   `providers.ts`、数据段只写内存历史。已整体对齐到 v8.3。

## 3. 保留的差异（有意为之）

- `docs/CLI.md` 的命令列表未新增子命令：stage-18 没有新命令，只有环境与行为变化，所以只在 §6
  环境变量表与 §7 自检示例增量更新，不制造“看起来有新命令”的错觉。
- `installed` 只看路径存在，不探测版本：与 REA readiness 口径一致；版本诊断仍由 `rea doctor` 承担，
  三份 review 与 `HANDOFF` 边界 13 都写了这一条。
- 落盘“尽力而为”：磁盘错误被吞掉，文档明确写“best effort”，不与“保证持久化”混用。
- `docs/REVIEW-stage18-*.md` 与 `.e2e/` 的区别：前者入库作为过程证据，后者是截图与临时状态，
  已被 `.gitignore` 排除（本轮为 review 文档加了 allowlist）。

## 4. 复算方式

```powershell
cd D:\dsh\plugins\dsh-rea-stage18
npm run ci:fast     # 50 文件 / 383 用例
npm run ci          # 追加 build + verify（locale 中英同构、文档存在、lib 新鲜）
git log --oneline -8
```
