# stage-15 第一轮 Review：安全与算法

结论：**PASS WITH NITS**。分析编排合并没有引入新的输入面、权限面或复杂度热点；
两项遗留风险均为既有边界，已登记。

审阅范围：`src/host/analysis.ts`、`src/cli/analyze.ts`、`src/host/routes.ts` 的 jobs 分支、
`src/host/index.ts` 的 target 探测迁移、`src/host/analysis.test.ts`。

## 检查

| 项 | 结论 | 证据 |
|---|---|---|
| 校验顺序未放宽 | 通过 | `prepareJob`：target → args/selector → runtime → 显式引擎；与路由原顺序一致 |
| 只对显式 `ghidra` 拦截 | 通过 | `normalized.provider === 'ghidra' && !runtime.ghidraPresent`；默认 provider 不阻断 |
| 无新增文件/网络输入面 | 通过 | `inspectTarget` 仍只做 `realpath + stat`；无 fetch/环境变量新增 |
| 错误信息不泄露敏感数据 | 通过 | 仅回传目标路径、Node 路径/版本、REA 脚本路径、Ghidra 路径，均为调用方已持有配置 |
| 复杂度 | 通过 | 每请求一次 target 探测、一次 runtime 探测、一次子进程；无循环/缓存变化 |
| 取消与超时 | 通过 | CLI 仍以配置 `jobTimeoutMs` 交给 `runReaJob`；目标探测 5s 上限并清理 timer |

## 发现

| ID | 级别 | 现象 | 处置 |
|---|---|---|---|
| R1-01 | P2 | target 在校验与子进程启动之间存在 TOCTOU 窗口 | 既有边界，登记；不新增可写路径，暂不修 |
| R1-02 | P2 | `inspectTarget` 超时错误未带 `path` 细节，CLI 只显示通用原因 | 可读性小问题，登记 |
| R1-03 | P2 | CLI 未把 Ctrl+C/SIGINT 转成 `AbortController` | 既有行为；进程退出会带走子进程，登记 |

## 结论

无 P0/P1。合并后的单一编排路径减少了“路由校验通过、CLI 校验不同”的漂移面。
