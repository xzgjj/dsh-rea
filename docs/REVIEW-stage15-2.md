# stage-15 第二轮 Review：架构、错误与资源

结论：**PASS**。边界方向正确：CLI 不再自行维护目标/运行时/引擎校验，HTTP 与 CLI 共用
`host/analysis.ts`；错误码与退出码映射保持一致，未引入生命周期模块依赖。

审阅范围：`src/host/analysis.ts`、`src/cli/analyze.ts`、`src/host/routes.ts`、
`src/host/index.ts`、`src/host/exec.ts`、`src/host/jobs.ts` 的依赖方向。

## 依赖与边界

| 边 | 结论 | 说明 |
|---|---|---|
| `analysis → exec/jobs` | 通过 | `jobs` 仅 `import type JobOutcome`，无运行时循环 |
| `routes → analysis` | 通过 | 路由只保留参数解析与 `jobs.start`；校验集中 |
| `cli → analysis` | 通过 | CLI 不再导入 `host/exec`、`shared/target`；只做展示与退出码 |
| `index → analysis` | 通过 | `inspectTarget` 从 index 迁出，避免两份实现 |
| `analysis → index/routes` | 通过 | 无反向依赖 |

CLI 仍导入 `host/config`、`host/runtime`（无状态装配），符合 `ARCHITECTURE.md` 更新后的
依赖列；未导入 `JobManager`、路由、MCP 挂载等有生命周期模块。

## 错误出口

| 场景 | 代码 | HTTP | CLI |
|---|---|---|---|
| 非绝对/空/NUL 目标 | `INVALID_TARGET` | 400 | 4 |
| 目标不存在/是目录 | `TARGET_NOT_FOUND` / `TARGET_NOT_FILE` | 404/400 | 4 |
| selector 非法、provider 非法 | `INVALID_REQUEST` | 400 | 2 |
| Node 不兼容 | `NODE_INCOMPATIBLE` | 503 | 3 |
| REA 缺失 | `REA_NOT_INSTALLED` | 503 | 3 |
| 显式 Ghidra 缺失 | `ENGINE_MISSING` | 503 | 3 |
| runtime 探针未知异常 | `INTERNAL` + `phase:runtime-probe` | 500 | 3 |
| 分析子进程失败 | `PROVIDER_ERROR` / `TIMEOUT` / `CANCELED` | 502/504/409 | 5 |

`prepareJob` 对已是 `ReaError` 的探针异常原样抛出，避免把有语义的码降级成 `INTERNAL`；
仅未知异常包装为 `INTERNAL`，路由行为与改造前一致。

## 发现

| ID | 级别 | 现象 | 处置 |
|---|---|---|---|
| R2-01 | P2 | `host/index.ts` 与 `host/analysis.ts` 各有一份 `withTimeout` | 语义相近但用途不同（目录浏览 vs 目标探测）；登记，后续可提纯 |
| R2-02 | P3 | `prepareJob` 同时服务 doctor 与 analyze，函数名偏窄 | 可读性；不阻塞，文档已说明“job”含 doctor |
| R2-03 | P2 | `RunDeps.run` 是测试接缝，生产始终走 `runReaJob` | 已有单测覆盖注入路径；登记 |

无 P0/P1；资源路径无新增句柄、监听器或未清理 timer。
