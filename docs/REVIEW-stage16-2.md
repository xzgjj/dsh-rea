# stage-16 review 2：边界与异常（boundary & exceptions）

范围：待答表生命周期、取消路径、HTTP 入口校验、并发/撞号。

| # | 发现 | 严重度 | 处理 |
| --- | --- | --- | --- |
| 1 | 已中止的 `signal` 不会触发 `abort` 事件，`ask()` 会永久挂起 | 高 | 进表前先判 `signal.aborted`，直接 `ASK_ABORTED` 且不发帧；单测断言 `pending=0`、`frames=0` |
| 2 | 订阅者（SSE/轮询客户端）抛错会打断广播循环，后续监听器收不到帧 | 中 | `emit` 逐个 `try/catch`，传输故障由传输层上报，表保持自洽；单测覆盖「register 抛错仍不失败」 |
| 3 | 注入的 id 生成器撞号会覆盖已有挂起项，前一个 Promise 悬空 | 中 | `claimId()` 撞号追加 `-2`；单测断言两条并存并分别结算 |
| 4 | 回合失败/隔离后问题仍挂起，工具调用可能拖住会话 | 高 | `quarantine()` 先 `cancelQuestions(conversationId)`；`disposeAgents()` 调 `cancelAllQuestions()` 并清表 |
| 5 | 用户关闭卡片与回合中止混为一谈 | 中 | 关闭 → `ASK_CANCELLED`；中止 → `ASK_ABORTED`；两者都广播 `outcome:'cancelled'`，工具结果可区分 |
| 6 | HTTP 入口可能接受半截答案 | 中 | `asAnswerBatch` 校验 `id/selected/custom` 类型；非法 → 400 `INVALID_REQUEST`；缺 `conversationId`/`rpcId` → 400；错误方法 → 405 |
| 7 | `bad-response` 若删表，UI 无法重答 | 中 | `respond` 校验失败时保留挂起项并返回 `bad-response`；路由把该回执原样透出 |

异常契约：`user-questions.ts` 只抛 `QuestionProtocolError`（6 个可达码：`EMPTY_QUESTIONS/BAD_INTENT/ASK_ABORTED/ASK_CANCELLED/INVALID_ARGUMENTS/INVALID_ANSWER`）；`question-channel.ts` 对外不抛，工具层兜底成 JSON。`DUPLICATE_PROVIDER` 与 `CALLER_NOT_LIVE` 保留在闭集合里用于与 min-agent 对齐，本插件当前没有 provider 注册表与调用方鉴权，**不可达**——已在 `docs/REVIEW-stage16-consistency.md` 注明，不假装覆盖。
