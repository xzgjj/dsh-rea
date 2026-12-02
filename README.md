# dsh-rea

DeepSeek Harness 的 REA（Reverse Engineer Anything）集成插件：把 REA 的 MCP 工具接进 DSH，
并在左栏提供一个整页工作台，用于状态检查、引擎诊断与页内分析（v2）。

- 入口：左栏「REA 工作台」→ 整页工作台（与 media-desk 等插件同一机制）
- 工具：`mcp__rea__*`（stdio MCP，serverName = `rea`；插件内部挂载官方 mcp-client）
- 隔离：引擎与 Node 全部在 `D:\rea-engines`，只进入 REA 子进程，不影响全局环境

## 目录

```
src/shared   纯函数与契约（无副作用，单测覆盖）
src/host     Host 半：配置、运行时探测、任务、MCP 挂载、/rea/api 路由
src/host/rea-adapter.ts  REA CLI 适配边界（版本范围、命令映射）
src/client   左栏入口 + 整页工作台 UI
src/cli      运维 CLI（doctor / verify / plan / analyze / catalog）
docs         契约、架构、CLI、版本适配、回滚、插件详情
```

## 开发

```bash
npm install        # 仅开发依赖（typescript / vitest / esbuild / @types/node / react）
npm run ci:fast    # typecheck + test（日常快速门禁）
npm run ci         # ci:fast + build + verify（提交前必跑）
```

## 安装到 DSH

DSH 插件页 → 添加插件 → 选择 `D:\dsh\plugins\dsh-rea`（本地目录安装）。
安装或更新客户端半后需要刷新页面（客户端模块在页面加载时注册）。

## 文档

- [接口契约](docs/CONTRACT.md)
- [工作台设计](docs/WORKBENCH-DESIGN.md)
- [交接文档](docs/HANDOFF.md)
- [快照与恢复](docs/SNAPSHOT.md)
- [架构与工程规范](docs/ARCHITECTURE.md)
- [版本管理与 REA 适配](docs/COMPAT.md)
- [CLI](docs/CLI.md)
- [回滚](docs/ROLLBACK.md)
- [插件详情](docs/DETAIL.md)
