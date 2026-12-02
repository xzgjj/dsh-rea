# Agent 设计：输入、注意力与输出

本文回答三个问题：这个工作台里的 Agent 是怎么被装配起来的、它每一轮看到什么（输入）、上下文
窗口怎么花（注意力设置）、结果怎么回到页面（输出）。它同时也是「为什么不是一个最小 Agent」的
说明：这里没有另造一个 agent 循环，而是把 DSH Harness 的 Agent 能力完整接进来，再做一层可测试的
投影。

## 1. 定位：复用 Harness，而不是自造循环

| 能力 | 归属 | 本插件做什么 |
|---|---|---|
| 多轮会话、消息历史、压缩 | DSH Harness `ctx.agents` | 通过 factory `create/resume` 取 handle，不自己存对话状态机 |
| 模型路由、采样、上下文窗口 | Harness 会话配置 | 只透传 `provider/model`，不猜参数 |
| 工具调用循环（tool-call → tool-result → 下一步） | Harness Agent | 把 `session.event` 投影成 UI 事件 |
| MCP 工具 | Host 半挂载的 `rea` MCP client | 提供 `mcp__rea__*`，另注册 `rea_web_search` / `rea_web_fetch` |
| 取消、超时、隔离 | Harness + 本插件 settlement | `turn/end`、`agent/error`、watchdog、abort 四条结算路径 |
| 对话持久化 | 本插件 `ConversationStore` | `state.json` 单写者，UI 重载可恢复 |

最小 Agent（`D:\ai\_my_project\dsh-min-agent`）只做「一次输入 → 一次模型调用 → 一段文本」。它没有
工具循环、没有跨轮上下文、没有取消与隔离、没有用量账本。工作台不能退化成它：工程分析必须能连续
调用 Ghidra 工具、必须能在一个会话里追问、必须在失败后还能继续。

## 2. 一轮的真实循环

```
用户消息
  → 组装输入（§3）
  → Harness 会话（create 或 resume）
  → 模型采样（step 1）
      ├─ 文本增量 → SSE delta（进回复）
      ├─ 思考增量 → SSE thinking（只展示）
      └─ 工具调用 → MCP 执行 → tool-result → step 2 …（直到没有工具调用）
  → 最终 assistant 文本 → ChatResponse.reply
  → 结算：turn/end / agent/error / watchdog / abort
  → 持久化 user+assistant 两条 turn（含 stats/trace/context）
```

循环的停止条件由 Harness 决定：没有新的工具调用且模型给出最终文本，或者出现错误/取消。插件不设
「最多 N 步」的硬编码，避免把 Harness 的预算策略复制成第二套真相；20 分钟 watchdog 只兜住
「连回合边界都没有」的静默卡死。

## 3. 输入（Input）

一次 `runAgentTurn` 的输入是 `AgentRunInput`：

| 字段 | 来源 | 作用 |
|---|---|---|
| `message` | composer 文本 | 本轮用户消息；附件以 `@路径` 引用 |
| `conversationId` | 当前会话 | 选择/复用 live handle；并发锁键 |
| `cwd` | 会话工作区 | 只接受绝对目录；作为 Agent 的 workspace |
| `model` | 模型助手页 | `provider/model` 路由；缺省跟随 Harness |
| `history` | 持久化 turn | 新会话时回放最近 8 轮（`priorTurns`） |
| `signal` | 浏览器/停止按钮 | 取消信号，触发 `agent.cancel({kind:'user'})` |
| `onDelta` / `onEvent` | SSE | 文本增量与运行事件出口 |

会话选择：优先 `resume(conversationId)`；resume 失败或没有历史时 `create` 并把最近 8 轮作为注入
消息。这个分支会在对话页以「上下文注入 · 会话 新建（回放最近 N 轮）」明示，用户能看到「它凭什么
知道前文」。

系统提示只有一段 `REA_PROMPT`（工作台角色、工具使用约束、回复语言），由 Harness 作为 system
section 注入；插件不拼接第二段隐藏提示，避免提示词漂移。

## 4. 注意力设置（Attention / 上下文预算）

这里说的「注意力设置」是上下文窗口里放什么、按什么优先级放，而不是采样温度：

| 占用项 | 策略 | 可观测信号 |
|---|---|---|
| 系统提示 | 固定一段，短 | `context` 事件 `system` |
| 历史 | 新会话回放最近 8 轮；续接会话由 Harness 管理 | `context` 事件 `session` |
| 工具结果 | 由 Harness 截断/折叠；插件只做展示截断（思考 2400 字、活动 40 行） | `stats.contextPercent` |
| 推理（reasoning） | **不进正文、不进历史**；只作为 `thinking` 事件展示 | SSE `thinking` |
| 模型路由 | 单轮覆盖，不写全局 | `context` 事件 `model` |
| 工具族 | REA MCP + 联网 | `context` 事件 `tools` |

窗口用量来自 Harness 的 `request/context`（`contextWindow`）与 usage 统计，`contextPercent =
inputTokens / contextWindow`；页面显示「缓存命中 98% · 6%」时，6% 就是这一项。插件不自己估算
token，避免出现两套账。

## 5. 输出（Output）

三层输出，互不越界：

1. **回复文本**：只来自 `text-delta` 与最终 `assistant/message` 的 `text` 块；`reasoning` 块被显式
   排除（单测「reasoning stays out of the reply」）。
2. **运行事件**：`turn / step / tool / context / thinking / stats`，每帧带 `at`，用于对话页内联
   活动与轨迹页时间轴；投影是纯函数（`shared/activity.ts` / `trajectory.ts`），Host 与页面共用。
3. **持久化回合**：`StoredTurn { role, text, stats?, trace?, context?, activity? }`。`stats` 是本轮用量，
   `trace` 是工具调用，`context` 是本轮注入项，`activity` 是同一组过程行，供刷新后对话页按 Harness
   的 step-summary 形态折叠回放。

页面渲染约定：助手行不打印模型名；运行中助手行顶部活动组默认展开（`正在执行 · N 条过程`），
结算后自动折叠为 `已完成，用时 21分35秒 · N 条过程`，点开才显示上下文/思考/工具明细。
这与 DSH 的对话/轨迹两页一致，模型名只在「模型助手」页配置。

## 6. 失败与隔离

| 场景 | 结算 | 用户可见 |
|---|---|---|
| `turn/end(reason=error)` / `agent/error` | `PROVIDER_ERROR`，隔离 handle | 独立错误条，下一条可继续 |
| 同一会话并发 | `CANCELED`（立即拒绝） | 「上一条仍在运行…」 |
| 浏览器 abort / 停止 | `agent.cancel` → `CANCELED` | 中性的「已停止。」 |
| 20 分钟无回合边界 | `TIMEOUT`，释放 `activeRuns` | 失败提示，可重试 |
| 正常结束但无文本 | `PROVIDER_ERROR`，隔离 | 提示模型或工具静默失败 |

失败不会回滚用户消息，也不会把半截回复当答案；`ChatResponse.reply` 缺失时直接报错，而不是
持久化空 turn。

## 6.1 子代理（复用 Harness 的调度事实）

DSH 的 `ctx.subagents` 已经负责创建、调度与回收子代理；本插件不自造调度器，只做两件事：

1. **观察**：`listDescendants(rootSessionId)` 只读目录，投影成 `SubagentView`（id/name/path、
   description、depth、activity、hasChildren、diagnostic reason）。不激活 dormant 子代理。
2. **控制**：`interrupt(childSessionId, { kind:'user' })` 只停该子代理的当前轮；主 Agent 继续运行。

页面统计栏每 3s（运行中）/8s（空闲）刷新一次，只经 `GET /rea/api/subagents`；关闭按钮只对
`running` 条目出现，走 `POST /rea/api/subagents/cancel`。深度与并行策略在系统提示中固定为
**1 / 3**，并同时作为页面文案显示；插件不修改 DSH 全局 `maxDepth/maxActiveSubagents`，避免
影响用户其它会话。`supported:false` 时页面明确说明宿主未挂载该服务，不伪造空列表。

## 7. 与页面/测试的边界

- `components.ts` 只负责渲染与交互；活动/轨迹的折叠、边界、宽度与页面归属都在
  `shared/activity.ts` / `trajectory.ts` / `subagents.ts` 里，单测覆盖。
- `agent.ts` 只依赖 `AgentFactoryLike` 接口，测试用假 Harness 注入事件，不启动真模型。
- `contract.ts` 是 DTO 唯一来源；文档 `docs/CONTRACT.md` §11 与常量 `CONTRACT_VERSION=8` 必须同步。
