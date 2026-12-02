# Agent 机制与场景（v7）

本文件把 DeepSeek Harness 的 Agent 事实核对到 `dsh-rea` 工作台，并列出本轮修复覆盖的场景。
目标不是复制 DSH 的完整调度器，而是让工作台的每个对话回合都有明确终点、可见失败和可恢复状态。

## 1. 从 DSH 核对的机制

来源：`deepseek-harness/packages/core/agent/README.md`、`runtime-types.ts`、`agent-loop/src/agent.ts`、
`session/src/types.ts`。

| DSH 机制 | 事实 | dsh-rea 的对齐方式 |
|---|---|---|
| `AgentStatus` | 只有 `idle` / `running`；dispose 后从 registry 移除，不是第三种 status | 不再把 `status === 'disposed'` 当作可复用条件；本地 `LiveAgent.disposed` 由工作台自己维护 |
| `whenIdle()` | 等待整个 agent 静止（turn close、checkpoint、排队 turn），**不结算某一条消息** | 不再用它判断单轮完成；仅作为历史兼容点保留在接口上，不参与回合结算 |
| `turn/end` | 每轮结束的耐久事件，携带 `completed / aborted / blocked / error / max-tokens / interrupted` | 作为主结算信号：收到 `turn/end` 即结束等待，并按 `reason` 决定成功、取消或失败 |
| `agent/error` | 步/轮级失败通知，可能先于 `turn/end` 到达 | 与 `turn/end` 竞速；先到即失败，不必等超时 |
| `cancel(cause, {keepInbox})` | 取消活动 driver；默认清空待处理 inbox | 用户停止改走 `POST /rea/api/chat/cancel`，Host 用内部 AbortController 中止等待，不关闭 SSE；结算后释放锁 |
| 浏览器断开 | 连接 signal 触发 abort | 仍作为兜底；取消路径与用户停止共用 `quarantine` |
| `agent/request-error` | 模型请求失败恢复 waterfall，可返回 `{kind:'retry'}` | 本轮不接管重试；失败原因原样上抛，避免把“已重试但仍失败”伪装成成功 |
| `followup()` | 只入队，不返回完成句柄 | Host 用 `turn/end` 判定完成，而不是等待 `followup` 的返回值 |
| 客户端视图 | DSH 用 Chat / Trajectory / Stats 顶部页签切换，不设常驻右栏 | 工作台改为「对话 / 运行 / 记录」顶部页签，蓝色下划线标记当前页 |

## 2. 回合状态机

```text
idle
  └─ send ─► running(streaming)
       ├─ turn/end(completed | max-tokens) ─► 成功：写入轮次、释放 activeRuns
       ├─ turn/end(aborted)                ─► 取消：显示「已停止。」，隔离 handle，释放锁
       ├─ turn/end(error)                  ─► 失败：显示模型/工具原因，隔离 handle，释放锁
       ├─ agent/error                      ─► 同上，提前结束等待
       └─ 20 分钟无 turn/end               ─► 超时：cancel + 隔离 handle，返回 TIMEOUT
```

关键不变量：

1. 同一 `conversationId` 同时只有一个 Host 回合；`activeRuns` 在该回合的 `finally` 中一定删除。
2. 失败、超时、取消都会 `quarantine(conversationId)`：从 `liveAgents` 删除并异步 dispose，下一轮
   重新 resume/create，绝不复用可能仍处于 `running` 的旧 handle。
3. 回合完成只认 `turn/end` / `agent/error` / 超时三者之一，不认 `whenIdle()`。
4. 前端 `sending` 只在请求真正 settle 后解除；点「停止」进入 `stopping`，不会提前放开发送。
5. 用户消息在发送时先乐观入列表；失败后保留，输入框恢复原文，错误以独立提示条显示。

## 3. 需求场景矩阵

| # | 场景 | 期望行为 | 覆盖 |
|---|---|---|---|
| 1 | 正常多轮 | 第二轮复用同一 live agent，上下文连续 | `reuses one live agent across turns` |
| 2 | 模型/工具失败 | `turn/end(error)` 上抛 `PROVIDER_ERROR` + 原因；错误条可见；下一轮可发 | `surfaces turn/end error…` |
| 3 | 失败但没有 `turn/end` | `agent/error` 先到即失败，不等到超时 | `fails fast on agent/error…` |
| 4 | 工具卡住、永不结束 | 20 分钟 watchdog 取消并隔离，返回 `TIMEOUT`；下一轮可发 | `times out a silent turn…` |
| 5 | 用户点停止 | 发送按钮进入「正在停止…」；cancel API 中止回合；SSE 发 `CANCELED` 后解锁，显示中性「已停止。」；再发一条正常 | UI 手工验收 + `cancelAgentTurn` 单测 |
| 6 | 浏览器断开 SSE | `request.signal` 触发 `cancel`，Host 隔离旧 handle；重进页面可继续 | `cancels the agent…` |
| 7 | 连点发送 | 第一轮未结束前第二次进入 Host 会被 `activeRuns` 拒绝，不会并发污染同一 session | `rejects a second concurrent turn…` |
| 8 | Agent 没有文本回复 | 不当成功；返回 `PROVIDER_ERROR`，提示模型或工具可能静默失败 | `executeTurn` 空回复分支 |
| 9 | 会话恢复失败 | `resume` 失败后退回 `create`，并注入最近 8 轮上下文 | `falls back to create and injects prior context` |
| 10 | 插件卸载 | 所有 live handle 标记 disposed 并 dispose | `disposes live handles` |
| 11 | 空“新对话”反复创建 | Host 复用未使用的活动草稿；列表只保留一个空草稿 | `reuses one untouched draft…`、`collapseEmptyConversations` |
| 12 | 刷新页面/重启 Host | 继续读取 durable session；迟到事件不会把新回合误判为失败 | 手工验收 |

## 4. 本轮修掉的根因

v6 的 `executeTurn` 只做 `await agent.whenIdle()`。DSH 明确说明 `whenIdle()` 不等某条消息；一旦工具
或 driver 不收敛，`whenIdle()` 永远不 resolve，`activeRuns` 条目也不会删除。下一次发送命中
`activeRuns`，Host 返回 `CANCELED('another turn is already running')`，前端把 `CANCELED` 一律显示成
「已停止。」，于是看起来“没有提示、后续对话无法进行”。

v7 的修正：

- 用 `turn/end` 作为单轮完成信号，`agent/error` 作为提前失败信号，watchdog 作为最终兜底。
- 任何非成功出口都 `quarantine` 旧 handle，下一轮从干净 agent 开始。
- `CANCELED` 在前端按来源区分：本地点停止显示「已停止。」；Host 忙显示「上一条消息仍在运行或正在停止，请稍候再试。」
- 停止不再立即 `setSending(false)`，而是等待请求 settle，避免“UI 以为空闲、Host 仍占锁”的窗口。

## 5. 不做的事

- 不实现 DSH 的 `agent/request-error` 自动重试 waterfall；工作台只负责把最终失败说清楚。
- 不实现 step 级中止（DSH 也没有只停一步、保留整轮的 API）；停止就是停整轮。
- 不把 `whenIdle()` 当作所有维护任务的同步点；持久化与 checkpoint 仍由 DSH 自己负责。
- 不复制 DSH 的 Stats 页全部指标；工作台只保留轮/步/tool/token/缓存/上下文六项。
