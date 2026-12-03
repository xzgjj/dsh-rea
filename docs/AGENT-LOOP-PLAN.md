# Agent 循环对齐与受限运行接口（调研与设计）

状态：待确认（本文只做定位与设计，未改任何生产代码）
日期：2026-12-03
范围：`dsh-rea` 的会话运行层（`src/host/agent.ts`、`routes.ts`、`shared/activity.ts`、`client/components.ts`），
基准：`deepseek-harness` 的 `packages/core/agent-loop`（包内唯一的具体循环实现）。

---

## 0. 结论速览

1. **“卡死”是并发语义错了，不是模型卡住**：同一会话已有回合在跑时，第二个请求被直接拒成 `CANCELED`（HTTP 409），
   而 Harness 的语义是 `steer()` 把新输入插到下一步、`followup()` 排队下一轮。拒掉之后页面只能等旧的回合收敛
   （最长看门狗 20 分钟），表现就是“发什么都没反应，重启才好”。
2. **“答非所问、找不到之前的回答”是上下文被主动丢弃**：任何非 `completed` 的回合都会 `quarantine()` 销毁句柄，
   且只有成功的回合才写入历史；用户已经看到的答案在失败时根本没落盘。下一次请求重建会话时只回放最近 8 轮、
   每轮截断 600 字，细节全丢。
3. **流式编排缺“终结帧”**：失败路径不补 `run` 的回合结束事件，`settleActivity()` 也只在成功分支调用，
   于是思考行/工具行停在 `running`，界面上就是一个没封口的块（截图二底部那种截断思考）。
4. **`turn/end` 闩锁没有按回合归属过滤**：任何 `turn/end` 都会结算当前回合。崩溃修复写入的 `interrupted` 目前
   不会派发给监听器（见 §2.4），所以这条今天多半打不到；但它是一个脆弱点，配合“失败也落历史”必须一起修。
5. **没有受限运行档**：agent 的工具栈来自宿主默认组合（bash/read/write…全在），没有“只跑对话、看不见代码、
   改不了项目”的能力档位，也没有给外部调用方的稳定反馈接口。

---

## 1. 现象 → 证据

| 截图现象 | 对应机制 | 代码位置 |
| --- | --- | --- |
| 回合停在半截思考，底部出现“继续”，点了没反应 | 失败/中断回合没有终结 `run` 帧，活动行状态不收敛；重发请求撞上并发拒绝 | `routes.ts:520-532`、`agent.ts:289`、`agent.ts:182-185` |
| “之前的工具调用已被中止。继续，让我重新做一遍环境检查。” | 这是 Harness 崩溃修复写入的合成工具结果（`repair.ts`），模型据此重试——上游行为正确 | `packages/core/session/src/repair.ts:94-131` |
| 刷新/重启后找不到刚才的回答 | 失败回合不 `history.append`，用户消息与部分答案一起消失 | `routes.ts:456-472` |
| 重新问就“答非所问” | 句柄被 quarantine 后重建，只回放最近 8 条、每条 600 字 | `agent.ts:379-389`、`agent.ts:505-511` |
| 必须先重启页面/应用 | 旧回合占着 `activeRuns`，取消是协作式的；工具有可能不响应 `signal` | `agent.ts:161-198`、`agent.ts:209-214` |

---

## 2. 上游循环解剖（以 `core/agent-loop` 为准）

### 2.1 回合与步骤

- 一个 driver 拥有一个 agent；`kick()` 循环 `while (await this.turn()) {}`（`agent.ts:210-223`）。
- `turn()`：先 `session.append('turn/start')`，再按 `next-step` 领取输入；一个回合可跑多个 step；每个 step 以
  `step/start` / `step/end` 包裹（`agent.ts:246-330`）。
- `step()`：调模型 → 落 `assistant/message` 完成锚点 → 有 tool-call 就 `executeToolCalls`，否则 `completed`
  （`agent.ts:332-401`）。**每个回合必然在 `finally` 里写一条 `turn/end`**（`agent.ts:316-323`），这是可重建性的根。
- 回合结束原因闭集合：`completed` / `max-tokens` / `blocked` / `error` / `aborted` / `interrupted` / `disposed`。

### 2.2 inbox：三种输入语义

| 方法 | 目标 | 唤醒 | 语义 |
| --- | --- | --- | --- |
| `followup()` | `next-turn` | 是 | 当前回合结束后开新回合 |
| `steer()` | `next-step` | 是 | 插到下一步（回合内的“打断并纠偏”） |
| `inject()` | `next-step` | 否 | 只注入上下文，不唤醒 |

实现见 `agent.ts:113-132`。关键细节：**abort 之后到达的唤醒输入会改成 `next-turn`**（`agent.ts:116-117`），
避免插进一个已经中止的活动。这就是“用户在我还在跑的时候又发一句”应该走的路径。

### 2.3 取消与收敛

- `cancel(cause)` 清 inbox（除非 `keepInbox`）并 abort 当前 phase 的信号（`agent.ts:134-140`）。
- abort 后、收敛前到达的唤醒会锁存 `wakeRequested`，在 driver 边界重放（`agent.ts:172-193`）。
- 取消只影响报告方式，不改变“已启动工具的结果要保留到收敛”的约定。
- **给调用方的启示**：不要用“拒绝新请求”来表达忙碌；用 `steer` / `followup` 表达排队与纠偏。

### 2.4 崩溃修复与 `interrupted`

- `interruptedTurnClosers()` 对未闭合的日志补写 `turn/end { kind: 'interrupted' }` 与合成工具结果
  （`packages/core/session/src/repair.ts:27-131`）。
- 修复是把 closer 作为 **seed** 交给 `sessions.prepare()`，而 `session/event` 是 “post-commit append feed”
  （`core/session/src/index.ts:66-78`），所以 seed 不会当新事件派发。**结论：`interrupted` 今天打不到活回合的闩锁，
  但闩锁本身仍未按 turn 号过滤，属于应该加固的脆弱点。**

### 2.5 插件该负责的部分

官方 README 明确：循环只管“调模型、跑工具、重复”；沙箱/权限/超时/压缩/子agent 都是插件
（`agent-loop/README.zh.md:74-84`）。所以“受限运行档”应当做在 `tools/pre-execute` 与工具组合上，而不是改循环。

---

## 3. 本项目现状与差距

| # | 差距 | 现状 | 后果 |
| --- | --- | --- | --- |
| F1 | 会话内并发 | `activeRuns` 命中即 `CANCELED`（`agent.ts:182-185`） | 二次发送被拒，页面锁死到旧回合收敛 |
| F2 | 取消没有可等待边界 | `cancelAgentTurn` 只 abort，不等收敛（`agent.ts:209-214`） | 前端“停止”后立刻重发仍可能撞 409 |
| F3 | 失败即销毁句柄 | `quarantine()` 覆盖 aborted/interrupted/error/空回复（`agent.ts:261-298`、`379-389`） | 重建会话 + 只回放 8×600 字，上下文断档 |
| F4 | 历史只记成功 | `history.append` 在 `answerTurn` 成功后才执行（`routes.ts:456-472`） | 用户看过的答案消失，重开找不到 |
| F5 | 事件不封口 | 失败分支无 `run(turn,end)`；`settleActivity` 只在成功调用（`agent.ts:289`） | 思考/工具行停在 `running`，UI 半截块 |
| F6 | 闩锁无归属 | `turn/end` 直接 `resolve`（`agent.ts:567-570`） | 未来引入更早的 turn/end（重放/修复/多路）即误结算 |
| F7 | 工具面不可裁剪 | 工具来自宿主默认组合 | 无法提供“不看代码、不改项目”的受限档 |
| F8 | 外部接口缺反馈流 | 只有浏览器 SSE（`delta/run/done/error`） | 命令行/其它调用方拿不到结构化思考与工具反馈 |

### 3.1 为什么“答非所问”会连锁

1. 某个回合因工具中止/超时/用户停止而收敛为 `aborted` → 抛 `CANCELED`。
2. `answerTurn` 抛错 → 不写历史 → 用户消息也丢。
3. `quarantine` 销毁句柄 → 下一条消息 `resume` 失败或重建 → 只注入 8 条截断摘要。
4. 模型缺上下文 → 答非所问；如果旧回合还没收敛，新消息还会直接 409（F1）。
5. 用户体感：卡住 → 刷新 → 历史里没有刚才那段 → 只能重说。

---

## 4. 目标设计

### 4.1 会话运行器（state machine）

```
idle ──send──▶ running ──settle──▶ idle
                 │  ├─ steer(input)   → 插 next-step（不新建请求）
                 │  ├─ followup(input)→ 排队 next-turn
                 │  └─ cancel()       → canceling ─收敛─▶ idle（发终结帧）
```

规则：
- 同一会话同时只允许一个 driver；**新输入永不 409**：`running` 时先 abort 旧回合（协作信号 +
  `agent.cancel`），等它发出 `turn/end` 并释放串行门后，再在同一个 `chat/stream` 请求里开新回合。
  不复用 `steer` 的“插进旧回合”语义——本工作台按“最新一条用户消息即新回合”建模；也不引入
  `202 + turnId` 第二协议，SSE 就是唯一回执通道。
- `/cancel` 幂等：重复调用返回 `{ canceled: false }`；取消后等到 `turn/end` 收敛再释放 `activeRuns`。
- 保持“每回合一个终结帧”：`done`（成功）或 `error`（失败），且失败前先发 `run(turn,end)`。

### 4.2 回合结算与历史

- `StoredTurn` 增加可选 `state: 'ok' | 'interrupted' | 'error'`（与 `reason`），旧数据缺省视为 `ok`。
- 失败回合也 `append`：`user` + `assistant`（部分文本、trace、activity），`state` 标中断；
  这样刷新后仍能看到“说到哪、停在哪”，下一轮也能带上完整上下文。
- 取消/超时不再 `quarantine`：只有“句柄不可用（`status==='disposed'`）或协议/错误”才销毁；
  上下文回放改为“完整历史 + 可配预算”（默认不再 8×600）。
- UI：中断回合显示“已中断”徽标 + 重试按钮（重试走 `steer/followup`，不是新会话）。

### 4.3 事件契约（RunEvent v2）

新增：
- `{ type: 'turn', phase: 'end', reason: 'completed'|'aborted'|'error'|'timeout'|'interrupted' }`
- `{ type: 'block', id, state: 'closed', outcome: 'ok'|'failed' }`（可选，用于显式封口）

客户端规则：
- `thinking` 行只在同一 `turn/step` 内合并；收到 `turn end` 或 `block closed` 必须 `settleActivity`。
- 失败时先收口再显示错误；不允许出现“无 caret 的 open 块”。
- `THINKING_LIMIT = 2400` 是显示上限，不是协议上限；截断只影响展示，不影响历史（历史保存原文或更大预算）。

### 4.4 受限运行档（capability profile）

目标：给外部调用方一个“能跑对话、能反馈、但看不见项目、改不了项目”的稳定接口。

| 档位 | 允许 | 明确禁止 |
| --- | --- | --- |
| `safe-chat`（默认） | `ask_user_question`；只读的 `web_fetch/web_search`（可选） | 一切 fs（read/write/edit/glob/grep）、exec/shell、MCP 项目工具、子 agent |
| `rea-readonly` | `safe-chat` + REA 只读分析工具（strings/symbols/xrefs…） | 写文件、执行任意命令、安装依赖 |

落地方式（对齐上游“权限是插件”的约定）：
- 每个 agent 作用域注册 `tools/pre-execute` 守卫：按工具名/参数拒绝（`tools.guard()` 单调策略）。
- 工具组合在 `setup` 里按档位裁剪，而不是靠提示词自律。
- `cwd` 固定为只读工作区；越界路径直接拒。
- 审计：每次拒绝发 `run(tool rejected)` 事件，模型侧得到结构化 `TOOL_DENIED`。

### 4.5 运行接口（CLI / HTTP / NDJSON）

```
dsh-rea loop "<prompt>" --url http://127.0.0.1:<port> --profile safe-chat --conversation <id> --json
# 输出：文本模式打印 delta 与 [tool]/[turn] 行；--json 为 NDJSON（delta / run / done / error）
# 退出码：0 成功；2 用法；3 工作台不可达；6 回合失败/超时
```

- 传输复用现成的 `POST /rea/api/chat/stream`（不新增 `/rea/api/loop`），鉴权沿用 `request-trust` 围栏；
  无 `Origin` 的脚本请求只要求 loopback `Host`。
- CLI 是纯 **HTTP 客户端**（不引入 harness 依赖、不碰项目文件系统、不读 `DSH_REA_*`）。
- 反馈回传三件套：思考增量、工具调用/结果、回合结束原因 + 统计。

---

## 5. 分阶段实施

| 阶段 | 内容 | 测试 | 验收 |
| --- | --- | --- | --- |
| S1 | 并发改为 `steer/followup`；取消幂等；失败也发终结帧 | 双请求不 409；cancel×2；失败帧序 `run end → error` | 二次发送不锁死；UI 无半截块 |
| S2 | 失败回合落历史（`state` 字段）；取消不 quarantine；回放预算可配 | 中断后 history 含部分答案；resume 不再只有 8 条 | 刷新后仍见中断答案；下一轮不答非所问 |
| S3 | `tools/pre-execute` 守卫 + `safe-chat` 档位；拒绝事件 | bash/read/write 被拒；web 放行；越界路径被拒 | 受限档跑通对话，零 fs 触达 |
| S4 | `dsh-rea loop` CLI + NDJSON；文档与契约同步 | 命令级冒烟（成功/中断/拒绝）；退出码 | 外部可驱动并拿到反馈 |

每阶段独立提交、独立回滚；`CONTRACT_VERSION` 只有在 S2/S4 的 DTO 变化确认后才动。

---

## 6. 测试矩阵（新增/回归）

- 并发：running 时 `steer` 合并进当前回合；`followup` 排队；`cancel` 后重发成功。
- 结算：`completed / aborted / timeout / error` 四路都必须有且仅有一个终结帧与一条 `turn/end`。
- 历史：中断回合刷新可见；`state` 缺省兼容旧数据；回放条数/字数上限生效。
- 守卫：黑名单工具逐个拒绝并断言 `TOOL_DENIED`；白名单放行；参数越界拒绝。
- 回归：现有 350 例全绿；`npm run ci` 不降级。

---

## 7. 非目标与风险

- 不改 Harness 循环本体（`packages/core/agent-loop` 只读复用）。
- 不做“多 agent 并行编排”；子 agent 沿用上游 `ctx.subagents`。
- 不在安全档里做“提示词约束代替权限”；权限必须是代码层拒绝。
- 风险：`steer` 语义会让“看起来是新问题”的消息插进旧回合；需要在 UI 上给出“正在纠偏”的可见反馈。

---

## 8. 待确认（已由用户拍板，2026-12-03）

1. S1–S4 全做，一次交付。
2. 允许 `StoredTurn.state` 可选字段进入契约（不提升 `CONTRACT_VERSION`）。
3. `safe-chat` 放行 `rea_web_search` / `rea_web_fetch`，其余工具（shell/文件系统/MCP）拒绝。

---

## 9. 实施结果（stage-17）

| 项 | 落地位置 | 验证 |
| --- | --- | --- |
| 最新输入抢占 + 串行门 | `src/host/agent.ts` `acquireTurn/startTurn` | `agent.test.ts` 抢占/取消用例 |
| 失败也落历史 | `src/host/routes.ts` `chatStreamTurn/persistPartial` | `routes.test.ts` 三例 |
| 失败不销毁句柄 | `agent.ts` `retireIfDisposed` | `agent.test.ts` dispose=0 |
| 终结帧收口 | `src/shared/activity.ts` `case 'turn'` | `activity.test.ts` |
| 能力档 | `src/host/capabilities.ts` + `ChatRequest.profile` | `capabilities.test.ts` + routes |
| CLI | `src/cli/loop.ts` + `main.ts` `loop` | `loop.test.ts` |
| 文档 | `CONTRACT.md` v8.2 增补、`CLI.md` §3/§6/§7/§8/§9、`testing.md`、`CHANGELOG.md` | `npm run ci` 全绿 |

与计划的偏差：S3 未用 `tools/pre-execute` 黑名单，改用上游既有的 `tools.guard`（scope 级、只拒绝、按名字匹配，
MCP 工具同样覆盖）；S4 未新增 `/rea/api/loop` 端点，直接复用 `chat/stream`，减少一条要长期维护的协议。
