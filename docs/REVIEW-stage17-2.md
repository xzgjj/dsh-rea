# Stage-17 独立 review #2：测试与错误路径

**范围**：新增/改写的测试文件与 `ERROR_CODES` 可达性。基线 `46 文件 / 350 例`。

## 用例覆盖核对

| 能力 | 用例 | 断言要点 |
|---|---|---|
| 最新输入抢占 | `agent.test.ts` 抢占用例 | 第二条到达后第一条 `CANCELED`，第二条成功 |
| 取消幂等 | `agent.test.ts` 取消端点用例 | 第一次 true、第二次 false；下一会话可继续 |
| 流中止 | `agent.test.ts` abort 用例 | 等 agent 启动后再 abort，`cancel` 恰好 1 次 |
| 失败落历史 | `routes.test.ts` 部分回答用例 | user + assistant(`state='interrupted'`,`reason='aborted'`) |
| 空回答 | `routes.test.ts` timeout 用例 | 只写 user 行 |
| 能力档 | `capabilities.test.ts` 6 例 | 三档矩阵、`TOOL_DENIED` 文案、guard 缺失降级 |
| 档位透传 | `routes.test.ts` | 非法 400；合法 `safe-chat` 进入 `chatStream` |
| 回放预算 | `agent.test.ts` + `routes.test.ts` | 只回放末 2 轮、每轮 10 字；非法类型 400 |
| `loop` | `loop.test.ts` 10 例 | 分帧、loopback、默认档、NDJSON、6/3 退出码 |
| 终结帧结算 | `activity.test.ts` | `turn/end` 把 running 行全部置 done |

## 发现并已修复

1. 旧基线有 6 例把“并发 409”“失败即 dispose”写死为期望。这些是**有意变更**，已改写为抢占/保留句柄，
   并在测试名里写清新语义，避免后来者误判回归。
2. 抢占用例最初在第二个请求发出前没有等待 agent 真正启动，存在竞态；改为 `vi.waitFor(messages.length===1)`。
3. 取消后“下一轮用另一工厂”的旧写法会命中 `liveAgents` 缓存；改为不同 `conversationId`，避免假通过。
4. 新增预中止用例：断言 `TurnFailureError` 且 `created=0`、`cancel` 不被误调。

## 缺口（接受）

- `status==='error'` 的句柄回收没有直接单测（fixture status 固定为 idle）；由 `retireIfDisposed` 分支覆盖代码，
  行为风险低。
- `loop` 的超时中止用注入 fetch 无法真实触发 `AbortError`，只覆盖了参数校验与退出码映射。
