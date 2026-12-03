# stage-16 核验：文档 ↔ 代码逐条对齐

| 条目 | 文档声明 | 代码事实 | 结论 |
| --- | --- | --- | --- |
| 工具名 | `ask_user_question` | `ASK_USER_TOOL_NAME` | 一致 |
| 描述 | 与上游逐字一致 | `ASK_USER_DESCRIPTION`（两段字符串同源） | 一致 |
| schema | `id/question/header/detail/options/multi_select/intent` | `ASK_USER_PARAMETERS` | 一致 |
| 答案 | `{answers:[{id,selected,custom?}]}` | `ASK_USER_OUTPUT_SCHEMA` + `renderAnswer` | 一致 |
| 错误码 | 9 个闭集合，独立于 8 码 | `QUESTION_ERROR_CODES`；6 个可达，`DUPLICATE_PROVIDER`/`CALLER_NOT_LIVE` 保留但不使用 | 一致（可达性已声明） |
| 帧 | `question/requested` / `question/resolved` | `QuestionFrame`，字段 `conversationId/rpcId/questions/outcome` | 一致 |
| 结算 | 先删表再结算，首个认领者获胜 | `claim()` 先 `pending.delete` 再广播 | 一致 |
| 拒收 | `bad-response` 不删表 | `respond()` 校验失败直接返回，不触 `claim` | 一致 |
| 取消 | 回合/隔离/卸载三路都以 `ASK_ABORTED` 收尾 | `cancelQuestions` / `cancelAllQuestions` + `signal` 监听 | 一致 |
| 端点 | `GET /rea/api/questions`、`POST /rea/api/questions/respond` | `routes.ts` 两段分支 | 一致 |
| 页面 | `docs/ask-question-card.html` 与 min-agent 卡片一致 | 由 `ui/ask-question-card.html` 原样复制（18823 字节） | 一致 |
| 基线 | 44 文件 / 327 例；typecheck 通过 | `npm run ci:fast` 实测 | 一致 |

实测证据（2026-12-03）：

```
npm run typecheck   ✓
npm run test        44 files / 327 tests passed
git status          clean after commits
```
