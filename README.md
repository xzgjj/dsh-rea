# dsh-rea

DeepSeek Harness 的 REA（Reverse Engineer Anything）集成插件：把 REA 的 MCP 工具接进 DSH，
并在「插件」页提供一个整页工作台，用于状态检查、引擎诊断与页内分析（v2）。

- 入口：DSH 左栏「插件」→「REA 工作台」标签页
- 工具：`mcp__rea__*`（stdio MCP，serverName = `rea`）
- 隔离：引擎与 Node 全部在 `D:\rea-engines`，通过 MCP 行 `env` 传入，不影响全局环境

## 目录

```
src/shared   纯函数与契约（无副作用，单测覆盖）
src/host     Host 半：配置、任务、/rea/api 路由
src/client   Plugins 页工作台 UI
src/cli      运维 CLI（doctor / verify / plan / analyze / catalog）
docs         契约、架构、CLI、回滚、插件详情
```

## 开发

```bash
npm install        # 仅开发依赖（typescript / vitest / esbuild / @types/node）
npm run ci         # typecheck + test + verify + build
```

## 安装到 DSH

DSH 插件页 → 添加插件 → 选择 `D:\dsh\plugins\dsh-rea`（本地目录安装）。

## 文档

- [接口契约](docs/CONTRACT.md)
- [架构与工程规范](docs/ARCHITECTURE.md)
- [CLI](docs/CLI.md)
- [回滚](docs/ROLLBACK.md)
