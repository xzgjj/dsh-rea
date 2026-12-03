# 测试规范（docs/testing.md）

本文件是 `dsh-rea` 的测试唯一口径：新增功能先按这里选层，实现后补齐对应用例；测试文件与实现同目录
（`*.test.ts`），跨进程/真实 HTTP 的用例放 `test/`。CI 以 `npm run ci` 为准，任何阶段未通过不得提交。

## 1. 分层与职责

| 层 | 位置 | 覆盖对象 | 不做什么 |
|---|---|---|---|
| 纯函数单测 | `src/shared/*.test.ts` | 契约校验、参数归一化、selector、结果截断、`ReplyExtractor` | 不碰文件系统与网络 |
| Host 单测 | `src/host/*.test.ts` | 路由分发、错误码映射、任务状态机、配置解析、运行时探测、MCP 挂载生命周期、`ConversationStore` | 不启动真实 REA（除 exec 集成） |
| Client 单测 | `src/client/*.test.ts` | 入口注册、locale、SSE 解析、渲染快照、意图解析、`@` 引用解析、会话分组、活动行结算 | 不依赖真实模型 |
| CLI 单测 | `src/cli/*.test.ts` | 参数解析、退出码映射、SSE 帧解析、`loop` 的 HTTP 交互 | 不连真实工作台（注入 fetch） |
| 集成测试 | `test/*.integration.test.ts` | 真实 HTTP carrier（loopback + Origin 栅栏）、真实子进程超时/取消 | 不依赖 Ghidra 完成全量分析 |
| 端到端 | 手工/`.e2e/*.py`（gitignore） | 真实模型对话（流式）、真实开源 exe、文件选择、任务状态、持久化重载 | 不进入 CI（依赖本机引擎与模型账号） |

## 2. 每类改动的必配用例

- 新增路由：`routes.test.ts` 覆盖成功、参数缺失 400、方法 405、错误码映射；涉及写状态时断言副作用。
- 新增错误码/分支：至少一个用例直达该码；`ERROR_CODES` 每个值必须有可达路径（保留码在
  `docs/ERRORS.md` 明示并有用例锁定映射）。
- 安全边界：`web-tools.test.ts` 必须覆盖 IPv4/IPv6 字面量、IPv4-mapped、DNS 私网答案与重定向；
  先断言工具返回错误，再断言没有发出请求。
- bundle 校验：`verify.test.ts` 覆盖缺产物、产物过期、locale 键不同构与 `files` 条目缺失。
- 新增持久化/并发：`history.test.ts` 覆盖原子写、损坏文件恢复、容量上限、并发串行、v1 迁移、
  多会话分组与 workspace 推断、畸形轮次/超长 workspace 清洗。
- 任务历史（v8.3）：`jobs-store.test.ts` 覆盖往返、缺文件、版本不符、损坏文件隔离、坏行丢弃与
  并发写串行；`jobs.test.ts` 覆盖首次读取回填、重启前 `running` 记为 `failed`、只持久化终态、
  同 id 时内存中的活任务优先。
- provider 配置（v8.3）：`providers.test.ts` 覆盖环境 > `providers.json` > 行配置的优先级、相对路径
  与未知键被丢弃、`REA_*` 透传、缺失/损坏文件、`installed` 只看路径存在；`mcp-mount.test.ts` 断言
  provider 变量确实进入子进程 `env`；`exec.test.ts` 断言 CLI 作业子进程同样合并这份环境且覆盖行默认值。
- 能力表（v8.3）：`formats.test.ts` 锁住行 id 唯一、`provider` 行必须带已知 provider、每行至少一个
  格式、以及「选择器扩展名必须都能在表里找到」；`capability-panel.test.ts` 断言三种状态、provider
  就绪文案、已配置路径可见与空表降级；`locale.test.ts` 断言 13 行 × 2 文案、7 个 provider 与 3 个
  状态键中英齐全，且英文能力文案里没有漏译的中文。
- 新增流式：`reply-stream.test.ts` 覆盖分块、转义、`\uXXXX`、字段不在首位、提前结束。
- 新增模型路由：`routes.test.ts` 覆盖 `/models` 与 `model` 覆盖透传；`chat.test.ts` 断言覆盖实际进入
  `prepareCall` 的 provider/model。
- 修复 bug：先写能复现的回归用例（命名为现象，如“ignores a corrupt state file”），再修。
- Agent 生命周期：`agent.test.ts` 必须覆盖 `turn/end(error)`、`agent/error` 提前失败、watchdog 超时、
  abort 取消、最新输入抢占旧回合，以及失败之后同一 `conversationId` 还能开始下一轮；不能只测成功路径。
  失败不再销毁句柄：断言 `dispose` 为 0 且第二轮复用同一 handle。
- 失败回合持久化：`routes.test.ts` 用 `TurnFailureError` 造部分回答，断言 `history.append` 收到
  user + 带 `state/reason` 的 assistant；空回答时只写 user；并断言 SSE 仍以 `error` 帧收尾。
- 能力档：`capabilities.test.ts` 覆盖三档的 `allowsTool` 矩阵、`TOOL_DENIED` 文案、`full` 无 guard、
  没有 `tools.guard` 的 Host 不报错；`routes.test.ts` 覆盖非法 `profile` 400 与合法值透传。
- `loop` CLI：`loop.test.ts` 覆盖 SSE 分帧（多行 data、尾帧残留）、`--url` 必须 loopback、默认
  `safe-chat`、非法 profile/超时退出 2、成功/JSON NDJSON、`error` 帧退出 6、不可达/非 2xx 退出 3。
- 运行事件/思考：`agent.test.ts` 断言 `context` 首帧（系统/会话/工作目录/模型/工具）、`thinking` 只
  展示不进 `reply`、每帧带 `at`、`turn/end` 带 `reason`；`activity.test.ts` 覆盖上下文单行、思考合并与
  上限、工具结果回填、失败态、`turn` 结束时结算 running 行、结算与 40 行上限。
- 轨迹：`trajectory.test.ts` 覆盖分组、无问题开轮、时长求和、无统计时的兜底宽度、单轮 100%、
  预览截断与运行中占位。
- 页面布局/子代理（v8.1）：`subagents.test.ts` 覆盖「仅对话页有 composer」与子代理排序
  （运行 > 诊断 > 结束、深度/名称稳定、输入不变）；`render.test.ts` 断言对话页双栏、设置栏、
  引擎下拉与 composer 同时存在；`api.test.ts` 断言子代理列表 URL 编码与取消 body；
  `host/subagents.test.ts` 覆盖 DTO 投影、不支持/诊断、空白 id、服务缺失与 `PROVIDER_ERROR`。
- 工作区空草稿：`history.test.ts` 覆盖未使用草稿复用；`components.test.ts` 覆盖空“新对话”只保留一个。
- 对话摘要 vs 轨迹载荷：`tool-presentation.test.ts` 覆盖标签映射、参数优先级、120 字截断、失败行取错误首行、
  ANSI 清理与 IN/OUT 载荷上限、思考尾行；`activity.test.ts` 用两张截图场景做回归——终端启动横幅不得顶替
  命令摘要、`{"query":"…"}` 必须显示为「联网搜索 · 查询词」。
- 配置新增键：`config.test.ts` + 所有构造 `ReaConfig` 的 fixture 同步补齐（tsc 会拦住遗漏）。

## 3. 命令

```bash
npm run typecheck   # tsc --noEmit（strict + noUncheckedIndexedAccess）
npm run lint        # biome lint（正确性规则；warning 不阻断，error 阻断）
npm run test        # vitest run，当前 52 文件 / 418 用例
npm run coverage    # vitest run --coverage（ratchet 基线，低于阈值即失败）
npm run build       # esbuild → lib/host、lib/cli、lib/client
npm run verify      # bundle 完整性（manifest/exports/patch/locale/icon/lib/版本一致性）
npm run ci:fast     # ci:typecheck + ci:lint + ci:test（快速门禁）
npm run ci          # ci:fast + ci:coverage + ci:build + ci:verify（提交前必跑）
```

CI 命名固定：`ci` 是唯一总闸门；`ci:fast` 跑类型、lint 与单测；`ci:typecheck` / `ci:lint` /
`ci:test` / `ci:coverage` / `ci:build` / `ci:verify` 对应单个阶段，供排障和分步调用。任何阶段失败
都不得提交。

覆盖率阈值是 ratchet：语句 68% / 分支 56% / 函数 61% / 行 70%（2026-12-03 stage-19 实测
68.28 / 56.24 / 61.22 / 70.86）。只允许上调；要下调必须在本文记录原因与替代验证方式。
`verify` 额外检查 `package.json.version` 与 `CHANGELOG.md` 最新版本标题一致。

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
9. Agent 工具与轨迹：发一条需要 MCP 工具的任务，SSE 出现 `run` 的 `tool` call/result；「对话」页运行中
   助手行顶部过程组展开，依次出现「上下文注入」「思考」「工具」；完成后自动折叠为
   「已完成，用时 X · N 条过程」，正文不含英文思考草稿；「轨迹」页有独立时间轴与
   系统/用户/上下文/工具/助手 行。
   **点「运行」同样必须走这条路径**：控件被组合成用户消息，分析过程与结论都落在当前对话，不新建 Job、
   不弹独立任务卡；跑完后该轮进入轨迹页。
10. Agent 失败恢复：发送中途点「停止」，按钮显示「正在停止…」；请求 settle 后解锁，显示「已停止。」；紧接着再发一条能正常进入新一轮；若 Host 返回失败，页面显示「运行失败」错误条与原因，输入框恢复原文。
11. 页签切换（v8.1）：对话页左右分栏，右侧约 20% 为设置栏，目标路径/选择/操作/分析引擎逐行排列，
    底部是紧凑的「运行」小按钮（宽度约 88px）；运行摘要（轮次/步数/tok/s/token/缓存/上下文）位于
    composer 下方，对话页没有「运行轨迹」摘要行与「清空对话」。引擎为下拉（含「自动判断」）。
    切到「轨迹」或「统计」时无 composer、内容占满、从顶部开始，不继承对话滚动位置。轨迹页左对齐，
    角色标签五色（系统灰/用户蓝/上下文绿/工具橙/助手紫），超长工具行截断而不撑高卡片。
12. 子代理（v8.1）：统计页右侧显示「子代理」栏与「委派深度 1 · 最多并行 3」；运行中的条目有状态点
    与「关闭」按钮，点击后调用 `POST /rea/api/subagents/cancel`，条目转为已结束；无子代理时只显示
    「暂无子代理。」；轮询失败静默保留上一次快照，不把 `no route` 等错误渲染成红字；服务不可用时
    显示「当前宿主不支持子代理管理。」而不是空列表。
13. 契约自愈（v8.1）：页面打开期间切换插件开关，Host 重载后 5s 内页面应通过 `no-store` 状态轮询把
    宿主契约更新为 8，顶部不一致告警消失，无需手动刷新页面。
14. 运行过程折叠（v8.1）：发出一个会调用工具的回合，运行中助手行顶部的 `drea-act-group` 必须
    `aria-expanded="true"`，摘要含「正在执行」「N 条过程」「用时 X」，行内有上下文/思考/工具；
    回合结束后同一组自动变为 `aria-expanded="false"`，只显示「已完成，用时 X · N 条过程」，
    明细行从 DOM 收起；重新加载页面仍显示该折叠摘要。Host 与页面共用 `shared/activity.ts`，
    `ChatResponse.activity` 必须写入 `StoredTurn.activity`（`history.test`、`agent.test` 覆盖）。
13. 联网：发一条需要最新外部信息的任务，Agent 调用 `rea_web_search` 后至少一次 `rea_web_fetch`，回答附可点击 URL，且不谎称未调用的工具。
14. `@` 引用：在 composer 输入 `@ls` 弹文件列表，点击后把 `@路径` 插入消息。
15. 模型助手：页签「工具目录」右侧的「模型助手」页显示 Host 模型目录，可保存单轮路由或跟随默认。
16. 搜索：抽屉内只检索对话（标题 + 正文）；不再有「Git」切换或 `git grep` 结果。
17. 对话记录（统计页）：「统计」页列出每条消息与工具调用；点消息看全文，点工具看「输入 / 输出」，
    失败输出标红，工具无结果时显示「运行中…」。
18. 真实 exe：对 `samples/micro/micro-2.0.15/micro.exe`（GitHub Release，12.3 MB，源码公开）跑
    「概览」，状态到 `succeeded`，结果卡显示时长与文本。受限终端里 REA 原生自检会拒绝，按下方
    「已知环境约束」从 DSH 桌面应用发起。
19. 官方启停：插件页开关停用后 8s 内 `/rea/api/status` 404、左栏入口消失；启用后恢复 200 并挂回。
20. 截图留档到 `.e2e/`（gitignore），交付说明附路径。v8.1 截图命名：`v8-chat-ui.png`、
    `v8-traj-ui.png`、`v8-stats-ui.png`、`v8-activity-live.png`、`v8-activity-collapsed.png`、
    `v8-activity-expanded.png`（覆盖同名 v8 截图）；v6/v5 历史截图保留。

21. 拖拽文件：从资源管理器把 `.exe`（或 png/jpeg/webp/gif）拖到工作台，浮层出现；松手后输入框出现
    `@C:\Users\<user>\.dsh\dsh-rea\imports\drea-...<name>`，提示「已加入 1 个文件」，磁盘文件字节与源一致。
22. Markdown 回答：提问「用 Markdown 给三条要点，开头一句结论，关键数字加粗」，回答应出现独立段落、
    列表、`<strong>` 与行内代码，而不是一整段；旧历史回合保持原样。
23. 拖拽互斥：Agent 回合运行中拖文件，浮层不出现、输入框不追加路径。
24. 并发/抢占：同会话在回合未结束时再发一条，旧回合以「已停止。」收尾，新回合随后开始；不出现 409 错误条，
    页面不锁死。
25. 失败可见：制造一次失败（或中途停止）后刷新页面，用户消息与半截回答仍在，历史行不丢失；
    运行过程行全部结算，不再有永久「运行中」。
26. `loop` CLI：工作台运行时执行 `node bin/dsh-rea.mjs loop "回一句 ok" --url http://127.0.0.1:<port>`，
    stdout 出现回答、退出 0；`--json` 每行可被 `jq` 解析；`--profile safe-chat` 下让模型读文件应得到
    `TOOL_DENIED` 而不是文件内容。
27. 任务记忆（v8.3）：跑一个 `analyze` 到 `succeeded`，刷新页面后「最近任务」仍列出该条（目标、状态、
    耗时）；重启 Host（关掉 DSH 再打开）后同样可见；运行中断的任务回填为 `failed`，错误信息说明
    重启。
28. provider 接入（v8.3）：在 `<dataDir>/providers.json` 写入 `REA_JADX_MCP_JAR` 绝对路径（文件不存在
    时也一样），「工具目录」能力栏显示「已配置，文件缺失」；补装该 JAR 后点「重启连接」，同一行变
    「可用」，且 `inspect_android_package` 从不可用变为可调用；整个过程不重启 DSH 会话。
29. 能力栏（v8.3）：工具目录底部出现「可解析格式与能力」表，`native` / `archives` 为「内置支持」，
    `android-code` 标「需要 provider（JADX）」，`runtime-state` 等三行为「不支持」；窄窗口（<900px）
    下表退化为单列，不横向溢出。

已知环境约束：REA 的 Windows 原生自检要求调用进程拥有普通用户令牌。在受限/沙箱终端里
`rea doctor` 会报 `windows-native-authority-unavailable`（protected DACL 拒绝访问），
这不是插件缺陷；验收须从 DSH 桌面应用或普通用户会话发起。

## 5. 覆盖基线

**全量 `npm run test`：52 文件 / 418 例（2026-12-03 stage-19）。覆盖率基线：语句 68.99% /
分支 57.00% / 函数 61.70% / 行 71.61%。**

- CLI：`main.test.ts` 4 例（错误码→退出码映射、包根锚定）；`analyze.test.ts` 8 例（成功、纯文本、
  缺目标 4、Node 不兼容 3、REA 缺失 3、provider 失败 5、probe 失败 3、显式 Ghidra 缺失 3）；
  `args.test.ts` 6 例（含布尔 `--json` 不吞目标）；`catalog.test.ts` 2 例；`config-load.test.ts` 4 例；
  `plan.test.ts` 4 例（含自定义 `mcpServerName`）；`verify.test.ts` 8 例（完整 bundle、缺 icon/lib、
  `requireBuild=false`、产物过期、locale 键不一致、版本标题漂移、无版本标题）；`version.test.ts` 1 例；`loop.test.ts` 10 例
  （SSE 分帧、loopback 校验、档位/超时校验、文本与 NDJSON 输出、error 帧 6、不可达/非 2xx 3）。
- 路由与错误映射：`routes.test.ts` 32 例（含 `ENGINE_MISSING` 显式 Ghidra 缺失 503、失败回合部分
  回答入库、空回答只写 user、`profile` 校验与透传）；
  `analysis.test.ts` 10 例（目标归一/缺失/目录、selector、probe 失败、Node 不兼容、显式 Ghidra、
  成功执行与准备失败不执行）；契约/结果/命令/目标：`contract 10 + result 9 + commands 7 + target 8 = 34 例`。
- 能力档：`capabilities.test.ts` 6 例（三档矩阵、`TOOL_DENIED` 文案、`full` 无 guard、可选 guard 降级）。
- 导入：`imports.test.ts` 6 例（字节一致、路径清洗、空/非法 base64、超限 413 且不落盘、单槽
  并发 429、尾部点与设备名归一）。
- 持久化：`history.test.ts` 26 例（含空工作区、盘符根、空草稿复用、stats/trace 持久化、损坏文件
  隔离副本、v4 每会话 NDJSON 一行一轮、截断行忽略、超大轮次截断、会话/状态字节预算压实、
  删除会话连带删转录、空补丁不改 `updatedAt`/active）。
- 原生目录：`folder-picker.test.ts` 8 例（Harness native 优先、取消、capability 抛错回退、Electron、
  PowerShell、非 Windows 不可用、命令启动失败）。
- Agent：`agent.test.ts` 22 例（delta/工具/统计、**上下文注入/思考隔离/时间戳**、resume 回退与
  prior 注入、跨轮复用、**最新输入抢占与取消端点幂等**、dispose、无 session log 累计、无 callId 结果、
  priorStats 续接、`turn/end(error)` 失败后复用句柄、`agent/error` 提前失败、沉默回合超时恢复、
  `replay` 预算按轮数与字数裁剪、会话日志增量累计且只读新增事件、句柄释放与 LRU 上限）。
- 活动与轨迹：`activity.test.ts` 8 例、`trajectory.test.ts` 6 例（纯函数，不依赖 DOM；含在途轮次、
  空快照与“不修改输入视图”、`turn` 结束结算 running 行）。
- 联网：`web-tools.test.ts` 14 例（搜索结果解析、HTML 清洗、公网校验、IPv4-mapped/IPv6 私网拒绝、
  文本类型、限读、注册降级、fetch 工具先拦截后请求）。
- 流式解析：`reply-stream.test.ts` 7 例。
- 拖拽导入：`imports.test.ts` 5 例（`.exe` 字节一致、路径/控制字符清洗、空与非法 base64、超限拒绝、
  Windows 尾点与设备名）；`routes.test.ts` 覆盖导入端点成功与 GET 405；`api.test.ts` 覆盖请求体。
- Markdown：`markdown.test.ts` 3 例（段落/标题/列表/围栏代码、有序列表与引用、行内加粗/代码/链接、
  `snake_case` 不误判斜体）。
- Client：`components.test.ts` 20 例（显式空工作区、新会话工作区解析、formatTokens、缓存命中率、
  `@` 解析、分组、对话记录扁平化、空“新对话”收敛、拖拽辅助函数与 base64 编码）；
  `subagents.test.ts` 3 例；`render.test.ts` 1 例（双栏/设置栏/引擎下拉/composer）；
  `api.test.ts` 12 例（含子代理 URL、取消 body、文件导入）；其余 `entry 2 / intent 3 / locale 4 /
  paths 5 / tool-locale 2`。
- Host 其它：`jobs.test.ts` 7；`mcp-mount.test.ts` 8；`subagents.test.ts` 9；`chat.test.ts` 7；
  `config.test.ts` 4；`runtime.test.ts` 6；`request-trust.test.ts` 6；`node-version.test.ts` 5；
  `exec.test.ts` 3（含 `SPAWN_FAILED`）；`index.test.ts` 1（`FORBIDDEN` 403 信封）。
- 真实子进程：`exec.integration.test.ts` 5 例（含超时杀进程树、取消）。
- HTTP carrier：`http.integration.test.ts` 6 例（含 Origin/信任栅栏、drives、native pick seam）。

新增用例后同步更新本节的数字与文件清单。








