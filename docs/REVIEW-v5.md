# dsh-rea v5 Review 记录（2026-12-02）

范围：阶段 A（工作区选择器 + 新对话）、阶段 B（盘符/桌面切换）、阶段 C（DSH Harness Agent、
上下文/编排/工具/联网/运行轨迹）。每轮使用独立检查视角；问题在当轮修复并留下回归用例。

## Review 1 — 契约与正确性

重点：HTTP/DTO 契约、错误码、并发与取消、持久化兼容。

发现并修复：

1. 安装版 Host `agent.session.events` 不是数组，统计抛出 `events is not iterable`。
   修复：`eventsOf()` 兼容数组 / 方法 / `.log`，并用进程内 live 计数器回退。
2. 重启后累计统计从 1 重新开始。修复：`LiveAgent.totals` + 最后一条 assistant turn 的
   `priorStats` 续接；重启续聊实测从 `turns=1` 续到 `turns=2`。
3. 中止时 `whenIdle` 抛错会被映射为 `INTERNAL`。修复：catch 后按 `signal.aborted` 抛 `CANCELED`。
4. 真实工具结果消息包含 `isError` 且可能缺 `toolCallId`，轨迹曾无法回填。
   修复：按 `isError` 判 `ok`，缺失 id 时匹配最近 pending 调用。

## Review 2 — UI 语义与安全边界

重点：工作区按钮语义、路径切换、右栏信息层级、联网工具的安全面。

发现并修复：

1. 顶部「+」仍是新建会话。修复：`chooseWorkspace()` 走原生 `folder/pick`，取消 no-op；
   「＋ 新对话」独立到工作区组底部，才创建会话。
2. 盘符根 `D:\` 被 `normalizeWorkspace` 裁成 `D:`。修复：保留盘符根反斜杠，补回归用例。
3. 运行轨迹曾在「分析设置」下方但没有明确的对话语义。修复：右栏标题改为「对话与运行」，
   并把运行轨迹固定到 `rail-head` 下、目标路径之上。
4. 联网工具初版 `fetch` 跟随重定向且一次性读完整响应，存在 SSRF/内存放大风险。
   修复：手动重定向逐跳校验公网、拒绝回环/私有网段、只读文本 content-type、300KB 上限、
   正文 20k 字符；新增 `isTextual` / `readBoundedText` 单测。

## Review 3 — 一致性、漂移与正文质量

重点：同一会话是否只有一条对话实现、回复是否混入推理、文档/契约/UI 是否漂移。

发现并修复：

1. `/rea/api/chat` 非流式仍走旧 Host llm，和流式 Agent 形成两套上下文。修复：除 `annotate`
   外统一走 `runAgentTurn`，`onDelta` 传空函数。
2. assistant message 的 `reasoning` 块被 `textOf` 一并拼接，真实测试中英文思考草稿出现在最终
   回复开头。修复：只保留 `type:'text'` 块；fixture 加入 `reasoning` 块并断言最终 `reply` 仍为
   `hello`；真实重启续聊回复仅为 `0.2.2-rc.5`。
3. 右栏 `rail.title/foot` 的 TS fallback 与 locale JSON 不一致，页面仍显示「分析设置」。
   修复：两处同步为「对话与运行」/`Chat & runs`。
4. 文档漂移：`docs/testing.md` 仍写 31 文件/182 例，`HANDOFF.md` 仍是 v4。
   修复：更新为 33 文件/213 例、v5 行为与边界，并新增本文件。
5. 对话正文是纯文本，模型输出 `**0.2.2**` 会原样显示星号。修复：`replyText()` 去掉标题/加粗/
   行内代码/链接语法，系统提示同时要求纯文本；`components.test.ts` 固化清洗行为。

## 核验调整（三轮之后）

- 全量 `npm run ci`：33 文件 / 213 用例通过，build + verify 通过。
- 真实 API：`/chat/stream` 出现 `run` 帧；MCP 工具链 9 次调用成功；搜索 + 抓取回复带来源。
- 真实 UI（headless Edge + CDP）：抽屉顶部「＋」、组下「＋ 新对话」、`⇅` 菜单 `C: / D: / 🖥 桌面`，
  点击后路径与列表切换正确。
- 一致性：`CONTRACT_VERSION=5`、`docs/CONTRACT.md`、`src/shared/contract.ts`、UI 与测试断言一致。

## 仍未闭环（如实）

- 桌面 DSH 实例未重启，仍是 v4 进程；需要重启后才会加载 v5。原生文件夹对话框只能在桌面实例点击确认。
- 360 搜索是公开页面适配，不保证 SLA；Agent 被要求用抓取原文交叉核对。
- v4 旧对话首次进入 Agent 时只注入最近 8 轮，不导入完整历史。
