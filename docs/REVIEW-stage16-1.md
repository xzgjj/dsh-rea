# stage-16 review 1：契约一致性（contract consistency）

范围：`src/host/user-questions.ts`、`src/host/question-channel.ts`、`src/host/agent.ts` 的注册点、`src/host/routes.ts` 的两个端点、`docs/ask-question-card.html`。

| # | 检查点 | 结论 | 证据 |
| --- | --- | --- | --- |
| 1 | 工具名与描述 | 逐字一致 | 与 `deepseek-harness/packages/interaction/tool-ask-user/src/index.ts:16-28` 对比：两段字符串相同 |
| 2 | 参数 schema 字段集 | 一致 | `ASK_USER_PARAMETERS` 为 `id/question/header/detail/options/multi_select/intent`，`required=['id','question']`；单测断言不存在 `value/recommended/preview` |
| 3 | 答案形状 | 一致 | `ASK_USER_OUTPUT_SCHEMA` 与 `renderAnswer` 同为 `{answers:[{id,selected,custom?}]}` |
| 4 | 帧名与字段 | 一致 | `question/requested` / `question/resolved`，字段 `conversationId/rpcId/questions/outcome`；上游用 `sessionId`，本插件以会话为粒度改名为 `conversationId` 并在 §3.2 声明 |
| 5 | 错误码隔离 | 一致 | 9 码独立集合，未并入第 10 节的 8 码；`CONTRACT_VERSION` 保持 8 |
| 6 | 工具失败表达 | **有意差异** | 上游抛结构化错误由 runtime 转文本；本插件沿用 `web-tools.ts` 的「失败即 JSON」：`{error:{name,code,message}}`。模型仍能读到 code，且不打断回合。已在 `CHANGELOG` 与 §3.2 记录 |
| 7 | 页面文案 | 一致 | 卡片内 `请选择一个选项或填写自定义答案。`、`请先完成这道问题。`、`推荐`、`输入你的答案` 与上游中文 locale 相同 |

结论：无阻塞项；两处**有意差异**（`conversationId` 字段名、JSON 失败形态）已写入契约文档，不是漂移。
