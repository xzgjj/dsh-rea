# v7 Review 记录（2026-12-02）

三轮 Review 的对象、发现与处置。结论以代码与测试为准，截图只作为 UI 证据。

## Round 1：Agent 生命周期与错误语义

范围：`src/host/agent.ts`、`src/host/agent.test.ts`、`src/shared/contract.ts`。

发现：

1. **根因确认**：v6 用 `await agent.whenIdle()` 结算单轮。DSH 的 `whenIdle()` 等待整个 agent
   静止，不结算某条消息；工具或 driver 不收敛时它永不 resolve，`activeRuns` 不删除，后续发送被
   当成并发轮次拒绝，前端又把 `CANCELED` 显示成「已停止。」。
2. **错误原因被吞**：`turn/end(error)` 只有 reason，没有 message；若不同时读取 `agent/error`，
   用户只能看到「模型调用失败」，无法区分鉴权、限流、工具崩溃。
3. **失败后复用脏 handle**：即使超时返回，旧 handle 仍留在 `liveAgents`，下一轮会再次挂起。
4. **取消语义**：浏览器 abort 与用户停止都应映射 `CANCELED`，但 UI 需要区分“我停的”与
   “上一轮还占着”。

处置：

- 删除裸 `whenIdle()` 等待，改为 `Promise.race`：`RunAccumulator.ended`（`turn/end` 闩锁）、
  `TurnFailure`（`agent/error`）、abort、20 分钟 watchdog。
- `turn/end.reason` 映射：`completed`/`max-tokens` 成功；`aborted` → `CANCELED`；
  `error`/`blocked`/`interrupted` → `PROVIDER_ERROR`。
- `agent/error` 的 `error.message/code/status` 透传到失败原因；新增 `failureText()` 统一 Error /
  LlmFailure / 字符串。
- 任何非成功出口都 `quarantine(conversationId)`：删除 live handle、标记 disposed、异步 dispose；
  下一轮重新 resume/create。
- 测试补到 12 例：`turn/end(error)`、`agent/error` 提前失败、25ms 超时后下一轮成功 resume、
  abort 只 cancel 一次。

遗留：失败回合目前不落成 assistant 消息，刷新后只剩用户气泡；是否持久化错误记录待 owner 决定。

## Round 2：页面布局与交互

范围：`src/client/components.ts`、`src/client/styles.ts`、`locale/*`。

发现：

1. **右栏常驻占宽**：v6 的 296px 栏让对话主列变窄，且「对话记录」在栏内滚动，和正文抢空间。
2. **页签切换继承滚动**：React 复用同一个滚动容器，从对话切到运行时直接落在底部，看不到统计顶部。
3. **发送按钮在左**：composer 用默认 flex 起点排列，发送按钮贴左，不符合 DSH 参考图。
4. **空草稿增殖**：每次点「＋ 新对话」都 `create()` 一个空会话；切换工作区又留下旧空草稿。
5. **停止后锁死**：`stop()` 立即 `setSending(false)`，但 Host 的 `activeRuns` 还没释放，下一次
   发送收到 `CANCELED`，只显示「已停止。」。
6. **只 aborted 请求不够**：第一版改为不立即解锁，但客户端直接 `abort()` SSE 仍会本地先 settle，
   Host 可能还占着 `activeRuns`；且 abort 异常被映射成「运行失败：signal is aborted without reason」。

处置：

- 删除 `drea-chat-body` 两列网格与常驻 `<aside>`；`.drea-thread` 设 `flex:1; width:100%`。
- 新增 `view: 'chat' | 'run' | 'records'` 与顶部居中页签「对话 / 运行 / 记录」，当前项蓝色文字 +
  2px 下划线；运行页含统计、轨迹、目标/操作/引擎/运行；记录页只留消息与工具详情。
- 切换 `view` 时重置滚动：运行/记录 `scrollTop=0`，回对话滚到底。
- composer `justify-content:flex-end`，发送按钮右下；左侧只保留“思考中/正在停止/运行中”提示。
- 空草稿：`ConversationStore.create()` 复用活动空草稿；`collapseEmptyConversations()` 只保留
  active 或最新一个；抽屉「＋ 新对话」上移到当前目录下方、搜索框上方。
- 停止：新增 `POST /rea/api/chat/cancel` 与 `cancelAgentTurn()`；页面点击停止只发 cancel，
  不关闭 SSE，Host 内部 abort 等待并发出 `CANCELED` 终结帧后才释放 `activeRuns`；
  `CANCELED` 用中性 `role="status"` 提示「已停止。」，不再套「运行失败」标题。
- 错误改为 `role="alert"` 卡片：「运行失败」+ 具体原因；失败时用户气泡保留、原文写回输入框。

实测：`.drea-rail` 不存在；`sendRight=1205` 与 `barRight=1205` 对齐；页签为「对话/运行/记录」；
抽屉只有一个 `.drea-ws-newchat`，列表仅一个空「新对话」。

遗留：页签命名是否改为 DSH 的「对话 / 轨迹 / 统计」待 owner 验收；composer 左侧是否补 `+`
（附件/权限入口）待定。

## Round 3：测试、CI 与交付

范围：`package.json`、`docs/*`、`.e2e/*`。

发现：

1. 原 `npm run ci` 把 typecheck/test/build/verify 串成一行，排障时无法单跑；文档仍写 224 用例。
2. 新 CSS 只在源码里改过，未重新 build，旧截图不能作为 v7 证据。
3. `docs/CONTRACT.md`、`HANDOFF.md`、`testing.md`、`WORKBENCH-DESIGN.md`、
   `WORKBENCH-CHAT-UX.md` 仍是 v6 的右栏口径。
4. Agent 修复只有单测，没有真实 UI 的“停止后继续发送”E2E。

处置：

- CI 命名固定：`ci`（总闸门）、`ci:fast`（typecheck+test）、`ci:typecheck`、`ci:test`、
  `ci:build`、`ci:verify`；底层 `typecheck/test/build/verify` 保留。
- `npm run ci:fast` 通过：34 文件 / 233 用例。
- 文档改为 v7 口径，新增 `docs/AGENT-SCENARIOS.md`（机制映射 + 12 个场景矩阵 + 根因）。
- 截图脚本 `.e2e/cdp-shot-v7.mjs` 生成对话/运行/记录/抽屉四张图。

已完成：

- 桌面 DSH 已重启加载 v7；主窗口已切到「REA 工作台」，截图确认顶部三页签、无右栏、发送右下
  （`.e2e/dsh-v7-rea-window4.png`）。
- 最新 CSS 重新 build，`v7-run-ui.png` 已重截；运行页顶部完整、字段占满宽度。
- 完整 `npm run ci` 通过：typecheck + 34 文件 / 233 用例 + build + verify。
- 真实 UI 停止恢复 E2E（`.e2e/cdp-stop-recover.mjs`）：发一条 → 1.8s 后点取消 → 中性「已停止。」→
  输入框恢复原文 → 紧接着发第二条 → 9s 后成功回复「继续」，未再出现 busy 锁死。

剩余：

- 提交 v7；提交信息区分功能与文档。
- 页签命名（「运行/记录」vs DSH「轨迹/统计」）与 composer 左侧 `+` 入口待 owner 验收。
