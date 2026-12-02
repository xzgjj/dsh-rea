# 版本管理与 REA 适配

## 分层

| 层 | 位置 | 是否依赖 REA 版本 |
|---|---|---|
| UI / HTTP DTO | `src/client/**`、`src/shared/contract.ts` | 否：只读 `/rea/api/*` 的 JSON |
| Host 编排 | `src/host/{routes,jobs,index}.ts` | 否：只处理任务、状态、MCP、HTTP |
| 进程执行机制 | `src/host/exec.ts` | 否：spawn/超时/杀树是通用机制；退出码语义来自适配层 |
| **REA 适配层** | `src/host/rea-adapter.ts` | **是**：版本范围、CLI 命令映射、退出码语义、包布局、`rea mcp` 子命令与协议版本 |
| 纯映射/解析 | `src/shared/commands.ts`、`src/shared/result.ts` | 是：参数顺序与输出归一化 |

约定：

- 新增/修改 REA 命令、参数、退出码、输出解析时，只改适配层与 `shared/commands.ts` / `shared/result.ts`；
  UI 与路由不改。适配层行为变化时递增 `REA_ADAPTER_VERSION`。
- `/rea/api/status` 返回 `contractVersion`（HTTP 契约版本）、`adapters.reaAdapterVersion`、
  `adapters.supportedReaMajors` 与 `runtime.reaSupported`。
- 新增不兼容的 HTTP 字段/语义时递增 `CONTRACT_VERSION`，并同步 UI 与文档。

## 支持的 REA 版本

| 适配层版本 | 支持 REA 主版本 | 说明 |
|---|---|---|
| 1 | 7.x | rea-agents 7.0.0；hot-cold 目录；`rea <kind> <target> [selector] --provider <id> --json`；`rea mcp`（MCP 协议 2024-11-05） |

`isSupportedReaVersion` 只看主版本；`status.runtime.reaSupported=false` 时工作台在 REA 行标注
「版本不支持」，状态/诊断仍可用。

## 适配一次 REA 升级的检查单

1. 在隔离运行时执行新版本 `rea --help` 与 `rea <kind> --help`，核对命令名、位置参数顺序、
   `--provider`、`--json`、退出码（doctor 仍可能以 1 表示不健康）。
2. 运行 `dsh-rea catalog` 复核 `rea mcp` 子命令与 MCP 握手（`MCP_PROTOCOL_VERSION`）。
3. 运行 `dsh-rea analyze <target> --kind decompile --selector <addr> --json`，确认
   `normalized_result` 的文本形态；如变化，更新 `src/shared/result.ts` 与 fixture。
4. 更新 `SUPPORTED_REA_MAJORS`（必要时 `REA_ADAPTER_VERSION`），跑 `npm run ci`。
5. 用真实目标跑一次工作台任务（`POST /rea/api/jobs`），核对耗时、provider、截断。
6. 更新本文件与 `docs/CONTRACT.md`，打 tag。

## 解耦边界（为什么 UI 不会随 REA 变坏）

- UI 只调用固定路由与固定 DTO；REA 的 CLI 变化不会进入 UI。
- MCP 工具的 schema 与描述由 REA 自己提供，UI 只展示 `name/description`。
- 任务执行统一走 `JobManager → runReaJob(adapter) → 子进程`，错误统一为 `ReaError`。
- 升级 DSH 本身时：`mcp-mount` 只从当前 profile 的 `node_modules` 用 Node 包解析
  `@deepseek-ai/dsh-mcp-client` 并校验包名，不用 argv 派生路径；客户端只依赖
  `slots`/`locale` 两个稳定服务。
