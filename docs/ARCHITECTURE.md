# 架构与工程规范

## 模块边界

| 层 | 目录 | 职责 | 依赖 |
|---|---|---|---|
| shared | `src/shared` | 纯函数与类型：契约、目标校验、任务状态机、CLI 参数构造、结果解析 | 无（不依赖 Node/React） |
| adapter | `src/host/rea-adapter.ts` | 唯一知道 REA 版本范围与命令映射的边界 | shared |
| host | `src/host` | 配置解析、运行时探测、任务管理、MCP 挂载、`/rea/api/*` 路由、错误边界 | Node 内置 + shared + adapter |
| client | `src/client` | 左栏入口 + 整页工作台（React 由宿主注入） | shared（打包内联） |
| cli | `src/cli` | 运维 CLI（doctor/verify/plan/analyze/catalog） | Node 内置 + shared + host 的无状态装配（`analysis`/`config`/`runtime`） |

规则：
- shared 不导入 host/client/cli；host 不导入 client；client 不直接执行进程。
- analyze 的目标、参数、运行时与显式引擎检查只在 `host/analysis.ts` 维护；HTTP 路由与 CLI
  都调用 `prepareJob`，CLI 只做退出码与文本呈现。CLI 不得导入路由、`JobManager`、MCP 挂载
  这类有生命周期状态的 host 模块。
- 外部接口（HTTP 路由、CLI 命令、config schema）只在 `docs/CONTRACT.md` 定义，代码实现与文档同改。
- REA CLI 的差异（命令、参数、退出码、输出形态）只允许出现在 `rea-adapter.ts`、`shared/commands.ts`、
  `shared/result.ts`；版本与适配策略见 `docs/COMPAT.md`。
- 错误：底层抛 `ReaError`，只在路由边界与 CLI 顶层转成输出；不吞错。

## 数据流

```
Client 工作台 --fetch /rea/api/*--> Host 路由
Host 路由 --> prepareJob（target/args/runtime/engine）
             ├─ JobManager --> rea-adapter（命令映射）
             │                 └─ spawn(node, reaScript, args, env) --> stdout JSON
             └─ mcpManager / 工具注册表 / 文件系统探测
CLI analyze --> prepareJob（同一校验顺序）--> exec --> spawn(...)
Host apply --> mountMcpClient(ctx)
                └─ 动态 import <profile 或安装目录>/@deepseek-ai/dsh-mcp-client
                   └─ ctx.plugin(...) 挂载 stdio MCP（工具名 mcp__rea__<tool>）
Client apply --> sidebar.panellist（左栏入口） + main（整页工作台）
```

为什么由插件挂载 MCP 客户端：桌面 profile 的 `dsh-mcp-client` Loader 行全部处于
disabled（高优先级层覆盖），行方案无法生效；插件内部挂载复用官方客户端，同时保留
`mcp__rea__*` 工具命名与 hot-cold 目录。

## 持久化

- 对话：`<dataDir>/state.json`（元数据，`version: 4`）+ `<dataDir>/conversations/<id>.ndjson`
  （一轮一行）。追加只写新字节，压实/清空/迁移才原子重写；`state.json` 始终 `.tmp` + rename。
  预算：200 轮/会话、50 会话、单轮 120k 字符、单会话 4 MiB、状态 32 MiB；超长轮次截断并置
  `truncated`，超预算丢最旧轮/最久未用会话。
- 句柄：每个会话一个 Harness session，`liveAgents` 最多保留 8 个空闲句柄，超出按
  `lastUsed` 关闭最久未用者；删除/清空会话或移除工作区时同步 `releaseAgent`。
- 任务：`<dataDir>/jobs.json`（最多 20 条终态，`.tmp` + rename）。

## 构建与运行

- 开发：TypeScript（strict），`tsc --noEmit` 只做类型检查。
- 产物：esbuild 打包 `src/host/index.ts → lib/host/index.js`、`src/client/entry.ts → lib/client.js`；CLI `src/cli/index.ts → lib/cli.js`。
- 测试：vitest，共享层与路由/任务状态机为重点；进程边界用注入的假实现。

## 测试分层

1. 单测（每次修改后必须跑）：shared 纯函数、host 配置解析、任务状态机、路由错误映射。
2. 集成：用假 spawn/假 mcpManager 驱动真实路由 handler（HTTP 级）。
3. 端到端（阶段末）：装进临时 profile，`dsh web --profile <tmp> --port 0` 启动，请求 `/rea/api/status` 验证 200；GUI 由用户确认。
4. 回归：每个修复 bug 的场景必须留成一条测试。

## CI

`npm run ci` = `ci:fast`（typecheck + Biome lint + test）→ `ci:coverage` → `ci:build` → `ci:verify`。
每次修改后跑通才继续。`src/cli/verify.ts`（`dsh-rea verify`）校验 manifest/exports/files/patch/locale/icon/文档、构建产物存在，以及 `package.json` 版本与 `CHANGELOG` 顶部标题一致。

## 快照与回溯

- git 提交按阶段打 tag（`stage-0` … `stage-14`），回滚 `git checkout <tag>`。
- 安装态回滚：插件页卸载 bundle，或恢复 profile 备份。
- 详见 `docs/ROLLBACK.md`。
