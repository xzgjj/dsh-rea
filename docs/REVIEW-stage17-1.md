# Stage-17 独立 review #1：语义与正确性

**范围**：`src/host/agent.ts`（抢占、串行门、终结帧、失败路径）、`src/host/routes.ts`（部分历史）、
`src/shared/activity.ts`、`src/shared/contract.ts`。对照 `D:\dsh\deepseek-harness\packages\core\agent-loop\src\agent.ts`。

## 核对结论

| 检查点 | 上游事实 | 本实现 | 结论 |
|---|---|---|---|
| abort 后再发消息的归属 | `send()` 在 `wakingAfterAbort` 时改判 `next-turn`（`agent.ts:113-118`） | 先 `controller.abort()`，等门释放后 `followup` | 一致：旧回合收尾、新回合开新 turn |
| 终态闭集合 | `turn/end.reason.kind` 为 completed/max-tokens/blocked/error/aborted/interrupted/disposed | `turnReason()` 直接沿用；`fail()` 只映射为 ReaError 码，不改 reason | 一致 |
| 失败是否可续接 | 上游 agent 失败后仍可 followup | 只在 `status === disposed/error` 时移除句柄 | 比旧行为更接近上游 |
| 取消幂等 | `cancel()` 可重复调用 | `cancelAgentTurn` 查表后 abort，无表返回 false | 一致 |
| 工具权限归属 | `tools.guard` 是 scope 级、只拒绝 | `registerCapabilityGuard` 在 setup 注册一次 | 一致，未自造 allow 语义 |
| 提问生命周期 | 失败回合必须回收挂起问题 | `fail()` 内 `cancelQuestions` | 修复了“不 quarantine 导致问题悬挂” |
| 运行过程封口 | `turn/end` 是唯一结算点 | `case 'turn'` → `settleActivity` | 一致 |

## 发现并已修复

1. **预中止回合没有部分内容**：原先直接 `throw ReaError`，路由不会落历史，用户消息仍会丢。
   改为 `TurnFailureError(..., { reply:'', state:'interrupted', reason:'aborted' })`，路由统一写 user 行。
2. **失败不再隔离后问题会悬挂**：`fail()` 缺少 `cancelQuestions`，已补，保持 v7 的“问题不越过回合”纪律。
3. **`status==='error'` 的句柄会被复用**：改为 disposed 或 error 都移除；`idle/running` 保留。

## 遗留取舍

- 串行门 `turnGates` 不主动清理（每会话一条 Promise 链，会话上限 50，可接受）；若未来放开会话数需加 GC。
- 能力档只在 agent 创建时注册；同会话切档不生效，已写入契约，UI 不提供切档入口。
