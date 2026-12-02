# 测试规范（docs/testing.md）

本文件是 `dsh-rea` 的测试唯一口径：新增功能先按这里选层，实现后补齐对应用例；测试文件与实现同目录
（`*.test.ts`），跨进程/真实 HTTP 的用例放 `test/`。CI 以 `npm run ci` 为准，任何阶段未通过不得提交。

## 1. 分层与职责

| 层 | 位置 | 覆盖对象 | 不做什么 |
|---|---|---|---|
| 纯函数单测 | `src/shared/*.test.ts` | 契约校验、参数归一化、selector、结果截断、`ReplyExtractor` | 不碰文件系统与网络 |
| Host 单测 | `src/host/*.test.ts` | 路由分发、错误码映射、任务状态机、配置解析、运行时探测、MCP 挂载生命周期、`ConversationStore` | 不启动真实 REA（除 exec 集成） |
| Client 单测 | `src/client/*.test.ts` | 入口注册、locale、SSE 解析、渲染快照、意图解析、`@` 引用解析、会话分组 | 不依赖真实模型 |
| 集成测试 | `test/*.integration.test.ts` | 真实 HTTP carrier（loopback + Origin 栅栏）、真实子进程超时/取消 | 不依赖 Ghidra 完成全量分析 |
| 端到端 | 手工/`.e2e/*.py`（gitignore） | 真实模型对话（流式）、真实开源 exe、文件选择、任务状态、持久化重载 | 不进入 CI（依赖本机引擎与模型账号） |

## 2. 每类改动的必配用例

- 新增路由：`routes.test.ts` 覆盖成功、参数缺失 400、方法 405、错误码映射；涉及写状态时断言副作用。
- 新增错误码/分支：至少一个用例直达该码；`ERROR_CODES` 每个值必须有可达路径。
- 新增持久化/并发：`history.test.ts` 覆盖原子写、损坏文件恢复、容量上限、并发串行、v1 迁移、
  多会话分组与 workspace 推断、畸形轮次/超长 workspace 清洗。
- 新增流式：`reply-stream.test.ts` 覆盖分块、转义、`\uXXXX`、字段不在首位、提前结束。
- 新增模型路由：`routes.test.ts` 覆盖 `/models` 与 `model` 覆盖透传；`chat.test.ts` 断言覆盖实际进入
  `prepareCall` 的 provider/model。
- 修复 bug：先写能复现的回归用例（命名为现象，如“ignores a corrupt state file”），再修。
- Agent 生命周期：`agent.test.ts` 必须覆盖 `turn/end(error)`、`agent/error` 提前失败、watchdog 超时、
  abort 取消，以及失败之后同一 `conversationId` 还能开始下一轮；不能只测成功路径。
- 运行事件/思考：`agent.test.ts` 断言 `context` 首帧（系统/会话/工作目录/模型/工具）、`thinking` 只
  展示不进 `reply`、每帧带 `at`；`activity.test.ts` 覆盖上下文单行、思考合并与上限、工具结果回填、
  失败态、结算与 40 行上限。
- 轨迹：`trajectory.test.ts` 覆盖分组、无问题开轮、时长求和、无统计时的兜底宽度、单轮 100%、
  预览截断与运行中占位。
- 工作区空草稿：`history.test.ts` 覆盖未使用草稿复用；`components.test.ts` 覆盖空“新对话”只保留一个。
- 配置新增键：`config.test.ts` + 所有构造 `ReaConfig` 的 fixture 同步补齐（tsc 会拦住遗漏）。

## 3. 命令

```bash
npm run typecheck   # tsc --noEmit（strict + noUncheckedIndexedAccess）
npm run test        # vitest run，当前 36 文件 / 249 用例
npm run build       # esbuild → lib/host、lib/cli、lib/client
npm run verify      # bundle 完整性（manifest/exports/patch/locale/icon/lib）
npm run ci:fast     # ci:typecheck + ci:test（快速门禁）
npm run ci          # ci:fast + ci:build + ci:verify（提交前必跑）
```

CI 命名固定：`ci` 是唯一总闸门；`ci:fast` 只跑类型与单测；`ci:typecheck` / `ci:test` /
`ci:build` / `ci:verify` 对应单个阶段，供排障和分步调用。任何阶段失败都不得提交。

单文件调试：`npx vitest run src/host/routes.test.ts`。

## 4. 端到端验收清单（每个交付阶段）

1. `npm run ci` 全绿；`git status` 只含预期改动。
2. 真实模型：在对话页发一条消息，观察到 `delta` 逐字出现、完成后草稿转为正式轮次。
3. 持久化：刷新页面后同一对话仍在；切换工作区会话后内容独立；`DELETE /rea/api/chat/history` 后清空。
4. 文件选择：「对话」页目标旁的「选择」打开目录，可输入绝对路径回车跳转，选中文件回填目标。
5. 工作区：页签行左侧 `☰ 工作区` 打开覆盖式抽屉，对话宽度不变；文件夹名为 basename；右键文件夹可重命名/移除，右键会话可置顶/重命名/归档/删除。
6. 工作区「＋」：点击调用操作系统文件夹对话框；Host 优先走 `ctx.directoryPicker` native，取消不新建会话；选中后空工作区出现在抽屉。当前目录下方的「＋ 新对话」才创建全局会话；每个分组标题右侧的「＋」必须把新会话落在该工作区。
7. 文件选择器：路径右侧「⇅」纵向列出所有可读盘符 + 桌面，每项为完整横条；点 `C:` 后路径变 `C:\` 并列出 C 盘，点「🖥 桌面」后路径变用户桌面并列出桌面文件。
8. Agent 多轮：同一会话连续两轮，第二轮能引用第一轮事实；刷新或重启 Host 后继续追问仍记得。
9. Agent 工具与轨迹：发一条需要 MCP 工具的任务，SSE 出现 `run` 的 `tool` call/result；「对话」页依次
   看到「上下文注入」「思考」「工具」与「深度求索中，用时 X」，完成后助手页脚「已完成，用时 X」，正文
   不含英文思考草稿；「轨迹」页有独立时间轴与 系统/用户/上下文/工具/助手 行。
   **点「运行」同样必须走这条路径**：控件被组合成用户消息，分析过程与结论都落在当前对话，不新建 Job、
   不弹独立任务卡；跑完后该轮进入轨迹页。
10. Agent 失败恢复：发送中途点「停止」，按钮显示「正在停止…」；请求 settle 后解锁，显示「已停止。」；紧接着再发一条能正常进入新一轮；若 Host 返回失败，页面显示「运行失败」错误条与原因，输入框恢复原文。
11. 页签切换：对话页顶部只有「对话 / 轨迹 / 统计」二级页签，当前项蓝色下划线；目标路径/操作/分析引擎/
    运行/清空对话只在对话页出现；切到「轨迹」或「统计」时内容从顶部开始，不继承对话滚动位置，也不
    出现目标表单。
12. 联网：发一条需要最新外部信息的任务，Agent 调用 `rea_web_search` 后至少一次 `rea_web_fetch`，回答附可点击 URL，且不谎称未调用的工具。
13. `@` 引用：在 composer 输入 `@ls` 弹文件列表，点击后把 `@路径` 插入消息。
14. 模型助手：页签「工具目录」右侧的「模型助手」页显示 Host 模型目录，可保存单轮路由或跟随默认。
15. 搜索：抽屉内只检索对话（标题 + 正文）；不再有「Git」切换或 `git grep` 结果。
16. 对话记录（统计页）：「统计」页列出每条消息与工具调用；点消息看全文，点工具看「输入 / 输出」，
    失败输出标红，工具无结果时显示「运行中…」。
17. 真实 exe：对 `samples/micro/micro-2.0.15/micro.exe`（GitHub Release，12.3 MB，源码公开）跑
    「概览」，状态到 `succeeded`，结果卡显示时长与文本。受限终端里 REA 原生自检会拒绝，按下方
    「已知环境约束」从 DSH 桌面应用发起。
18. 官方启停：插件页开关停用后 8s 内 `/rea/api/status` 404、左栏入口消失；启用后恢复 200 并挂回。
19. 截图留档到 `.e2e/`（gitignore），交付说明附路径。v8 截图命名：`v8-chat-ui.png`、
    `v8-traj-ui.png`、`v8-stats-ui.png`；v6/v5 历史截图保留。

已知环境约束：REA 的 Windows 原生自检要求调用进程拥有普通用户令牌。在受限/沙箱终端里
`rea doctor` 会报 `windows-native-authority-unavailable`（protected DACL 拒绝访问），
这不是插件缺陷；验收须从 DSH 桌面应用或普通用户会话发起。

## 5. 覆盖基线

**全量 `npm run test`：36 文件 / 249 例（2026-12-02 v8）。**

- 路由与错误映射：`routes.test.ts` 24 例；契约/结果/命令：`contract/result/commands` 共 23 例。
- 持久化：`history.test.ts` 19 例（含空工作区、盘符根、空草稿复用、stats/trace 持久化）。
- 原生目录：`folder-picker.test.ts` 8 例（Harness native 优先、取消、capability 抛错回退、Electron、
  PowerShell、非 Windows 不可用、命令启动失败）。
- Agent：`agent.test.ts` 14 例（delta/工具/统计、**上下文注入/思考隔离/时间戳**、resume 回退与
  prior 注入、跨轮复用、并发拒绝、取消、dispose、无 session log 累计、无 callId 结果、priorStats
  续接、`turn/end(error)`、`agent/error` 提前失败、沉默回合超时恢复）。
- 活动与轨迹：`activity.test.ts` 6 例、`trajectory.test.ts` 6 例（纯函数，不依赖 DOM；含在途轮次与空快照）。
- 联网：`web-tools.test.ts` 12 例（搜索结果解析、HTML 清洗、公网校验、文本类型、限读、注册降级）。
- 流式解析：`reply-stream.test.ts` 7 例。
- Client：`components.test.ts` 18 例（显式空工作区、新会话工作区解析、formatTokens、缓存命中率、
  正文清洗、`@` 解析、分组、对话记录扁平化、空“新对话”收敛）。
- 真实子进程：`exec.integration.test.ts` 5 例（含超时杀进程树、取消）。
- MCP：`mcp-mount.test.ts` 8 例（含 generation 防重复挂载、卸载竞态）。
- HTTP carrier：`http.integration.test.ts` 6 例（含 Origin/信任栅栏、drives、native pick seam）。

新增用例后同步更新本节的数字与文件清单。


