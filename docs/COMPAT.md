# 版本管理与 REA 适配

## 分层

| 层 | 位置 | 是否依赖 REA 版本 |
|---|---|---|
| UI / HTTP DTO | `src/client/**`、`src/shared/contract.ts` | 否：只读 `/rea/api/*` 的 JSON |
| Host 编排 | `src/host/{routes,jobs,mcp-mount,runtime}.ts` | 否：只处理任务、状态、MCP |
| **REA 适配层** | `src/host/rea-adapter.ts` + `src/shared/commands.ts` | **是**：唯一知道 CLI 命令/参数/版本范围的地方 |
| 配置 | `src/host/config.ts` + `cordis.patch.yml` | 否 |

约定：

- 新增/修改 REA 命令、参数、输出解析时，只改适配层与 `src/shared/result.ts`；
  UI 与路由不改。适配层行为变化时递增 `REA_ADAPTER_VERSION`。
- UI 需要的每个字段都在 `src/shared/contract.ts` 与 `docs/CONTRACT.md` 里；
  适配层不得把 CLI 原始结构泄漏给 UI。
- `/rea/api/status` 返回 `contractVersion`（HTTP 契约版本）与
  `runtime.reaSupported`（当前 REA 版本是否在支持范围）。
- 新增不兼容的 HTTP 字段/语义时递增 `CONTRACT_VERSION`，并同步 UI 与文档。

## 支持的 REA 版本

| 适配层版本 | 支持 REA 主版本 | 说明 |
|---|---|---|
| 1 | 7.x | 当前发布（rea-agents 7.0.0），hot-cold 目录、`rea <kind> <target> [selector] --provider <id> --json` |

`isSupportedReaVersion` 只看主版本；`status.runtime.reaSupported=false` 时工作台在 REA 行标注
「版本不支持」，但状态/诊断仍可用。

## 适配一次 REA 升级的检查单

1. 在隔离运行时执行新版本 `rea --help` 与 `rea <kind> --help`，核对命令名、位置参数顺序、
   `--provider`、`--json`、退出码（doctor 仍可能以 1 表示不健康）。
2. 运行 `dsh-rea analyze <target> --kind decompile --selector <addr> --json`，确认
   `normalized_result` 的文本形态；如变化，更新 `src/shared/result.ts` 与 fixture。
3. 更新 `SUPPORTED_REA_MAJORS`（必要时 `REA_ADAPTER_VERSION`），跑 `npm run ci`。
4. 用真实目标跑一次工作台任务（`POST /rea/api/jobs`），核对耗时、provider、截断。
5. 更新本文件与 `docs/CONTRACT.md`，打 tag。

## 解耦边界（为什么 UI 不会随 REA 变坏）

- UI 只调用固定路由与固定 DTO；REA 的 CLI 变化不会进入 UI。
- MCP 工具的 schema 与描述由 REA 自己提供，UI 只展示 `name/description`。
- 任务执行统一走 `JobManager → runReaJob(adapter) → 子进程`，错误统一为 `ReaError`。
- 升级 DSH 本身时：`mcp-mount` 动态解析 profile/安装目录里的 `dsh-mcp-client`，
  并用 `ctx.plugin` 挂载；客户端只依赖 `slots`/`locale` 两个稳定服务。
