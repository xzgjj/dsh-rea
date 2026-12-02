# dsh-rea 接口契约（v8，2026-12-02 定稿）

本文件是插件对外接口的契约来源。实现、CLI、UI 与测试必须与本文件一致；变更契约先改本文件。
契约版本常量 `CONTRACT_VERSION`（当前 **8**）随 `/rea/api/status.contractVersion` 暴露；UI 依赖的 DTO
字段定义在 `src/shared/contract.ts`，两处必须同步。

v8 变更：二级页签改为 DSH 同名的「对话 / 轨迹 / 统计」；**目标路径、操作、分析引擎、运行、清空对话
回到对话页**（轨迹页与统计页不再重复表单）；轨迹页独立展示时间轴与每轮的「系统 / 用户 / 上下文 /
工具 / 助手」；对话页内联流式显示「上下文注入」「思考」「工具调用」与「深度求索中，用时 X」，助手行
不再显示模型名，改为页脚「已完成，用时 21分35秒」。`RunEvent` 增加 `at`（epoch ms）、
`context`（每轮真实注入项）与 `thinking`（reasoning 增量，只展示不进入回复）；新增 `ContextItem`，
`ChatResponse.context` 与 `StoredTurn.context` 持久化注入项。契约常量由 6 提升为 8。

v7 变更（保留）：对话页删除常驻右侧控件栏，改为「对话 / 运行 / 记录」二级页签（居中、当前项蓝色下划线）；
composer 发送按钮移到右下角，停止请求 settle 前保持「正在停止…」并锁定发送；停止改走
`POST /rea/api/chat/cancel`，不关闭 SSE，Host 结算后 UI 显示中性的「已停止。」提示而不是「运行失败」；
工作表抽屉把
「＋ 新对话」移到当前目录下方、搜索框上方，列表只保留一个未使用的空草稿；Agent 回合以
`turn/end` / `agent/error` / 20 分钟 watchdog 结算，失败、超时、取消均隔离旧 handle 并释放
`activeRuns`；CI 脚本固定为 `ci` / `ci:fast` / `ci:typecheck` / `ci:test` / `ci:build` / `ci:verify`。

v6 变更（保留）：原生目录选择改为优先复用 DSH 的 `ctx.directoryPicker` 能力 seam（`native.pick(signal)`），
Electron `dialog` 仅作兼容回退，Windows PowerShell + WinForms 为最后回退；删除会话搜索中的 Git 模式与
`GET /rea/api/git/search`；工作区抽屉把「＋ 新对话」置顶并用分隔线与分组隔开，每个工作区分组标题右侧
新增「＋」在**该工作区内部**新建对话；文件选择器盘符/桌面菜单改为右侧纵向、每项完整横条；对话右栏新增
「对话记录」，按时间列出用户/助手消息与工具调用，并展示工具输入/输出或消息全文。

v5 变更（保留）：工作区抽屉顶部「+」改为原生文件夹选择器（`POST /rea/api/folder/pick`）并通过
`POST /rea/api/chat/workspace` 添加空工作区；文件选择器新增 `GET /rea/api/drives`（本机可读盘符 + 桌面）
与路径切换菜单；对话升级为 DSH Harness Agent（多轮、工具调用、上下文管理、运行轨迹、
`rea_web_search`/`rea_web_fetch` 联网），`ChatResponse` / `StoredTurn` 增加 `stats` 与 `trace`，
SSE 增加 `event: run`。

v4 变更（保留）：新增「模型助手」页签；工作区入口上移到页签行并使用覆盖式抽屉；删除 composer 下方
「文件 / 计划」按钮；工作区显示名改为 `basename(path)` 或自定义名称；新增会话/工作区右键管理、
对话全文搜索。`ConversationSummary` 增加 `workspaceName/pinned/archived`，
`ChatHistoryView` 同步；新增 `PATCH|DELETE /rea/api/chat/conversation`、
`PATCH|DELETE /rea/api/chat/workspace`、`GET /rea/api/chat/search`。

v2 变更（保留）：`POST /rea/api/chat/stream`（SSE）、`GET /rea/api/tree`、`ChatResponse.turns` 与
`JobView.target`；右侧「模型注释」列删除；配置新增 `dataDir`。

## 1. 入口与界面

- 入口：DSH 左栏「**REA 工作台**」图标（`sidebar.panellist`，`id=rea-workbench`，`order=6`），
  点击打开同名整页工作台（`main`，`key=rea-workbench`）。机制与 `dsh-media-desk` 等插件一致。
- 不新增右上角按钮；插件启用时注册，停用时注销。
- 客户端模块在页面加载时注册：安装/更新后需要刷新页面。页面已加载过插件时，Host 被官方开关停用后
  客户端 3s 心跳失败会注销入口；重新启用后心跳成功会自动挂回。唯一硬边界是「页面加载时插件处于停用
  → 首次启用需刷新一次」，因为 DSH 的客户端模块图在 boot 时固定。

## 2. 页面功能区

页签顺序固定为「对话 / 最近任务 / 引擎与运行时 / 工具目录 / 模型助手」；工作区触发器
（`☰ 工作区`）固定在页签行最左侧，抽屉以遮罩覆盖内容区，不压缩对话宽度。

| 区域 | 内容 | 数据来源 |
|---|---|---|
| 对话（默认页） | 对话占满整页宽度；二级页签「对话 / 轨迹 / 统计」；composer 支持 `/` 菜单和 `@` 文件引用，发送按钮固定在右下角；**目标路径 / 操作 / 分析引擎 / 运行 / 清空对话 固定在本页 composer 上方**；下一行是「运行轨迹」摘要（`N 轮 · N 步 · tok/s · token 总量 · 缓存命中 · 上下文占用`）。点「运行」不直接创建 Job：控件组合成一条用户消息走 `chat/stream`，Agent 调用 REA 工具，结果作为同一轮助手回答 | `GET /rea/api/models`、chat history、tree、jobs |
| 对话流（本页） | 用户消息与助手回答按时间排列；运行中内联显示「上下文注入 · 系统提示 / 会话 / 工作目录 / 模型路由 / 工具」「思考 · …」「工具 · 名称 参数」「深度求索中，用时 X」；助手行不显示模型名，完成后页脚显示「已完成，用时 X」 | SSE `run` 帧 / `ChatResponse.context` / `StoredTurn.stats` |
| 轨迹（二级页签） | 独立时间轴（按每轮 `stats.durationMs` 分配宽度）与「时长 / 轮次 / 调用 / 子调用」摘要；每轮一张卡，自上而下为 系统 / 用户 / 上下文 / 工具 / 助手；**不出现目标表单** | `StoredTurn`（`stats` / `trace` / `context`） |
| 统计（二级页签） | 累计用量、最近工具调用、对话记录明细（用户/助手全文、工具输入/输出，失败标红）；**不出现目标表单** | 当前 `turns[].stats/trace` |
| 工作区抽屉 | 顶部「+」打开操作系统文件夹选择器并添加空工作区；当前目录下方是「＋ 新对话」，搜索框位于其后，再以分隔线与工作区分组隔开；每个分组标题右侧的「＋」在该工作区内新建对话；文件夹按 `workspaceName` 显示；搜索只检索对话；文件夹与会话均可右键重命名、删除，会话另可置顶、归档 | pick/workspace、search、conversation 接口 |
| 文件选择器 | 路径输入右侧「⇅」展开本机可读盘符与桌面，纵向排列且每项为完整横条；点选后浏览对应目录 | `GET /rea/api/drives`、`GET /rea/api/tree` |
| 最近任务 | 任务列表（状态、耗时、错误、目标路径） | `GET /rea/api/jobs` |
| 引擎与运行时 | 路径、版本、就绪状态；重新检查、重启连接 | status + restart |
| 工具目录 | 运行时注册的 `mcp__rea__*` 工具（中文说明、搜索） | `GET /rea/api/catalog` |
| 模型助手 | 提供方/模型下拉，保存为当前浏览器的单轮模型路由；可「跟随 Harness 默认」 | `GET /rea/api/models` |

## 3. Host API（前缀 `/rea/api`）

每个请求先经过浏览器信任栅栏（Host 必须是 loopback；`sec-fetch-site: cross-site` 拒绝；
带 Origin 时须与 Host 同 authority；`Origin: null` 拒绝），不通过返回 403 `FORBIDDEN`。

统一响应：成功 `{ "ok": true, "data": ... }`；失败 `{ "ok": false, "error": { code, message, details? } }`。

| 方法 | 路径 | 说明 | 成功 | 主要错误（HTTP） |
|---|---|---|---|---|
| GET | `/rea/api/status` | 状态快照（含 contractVersion、adapters、runtime、mcp、jobs） | 200 | — |
| POST | `/rea/api/restart` | 重启 REA MCP 连接（内部挂载时先卸载再挂载） | 200 | 503 |
| GET | `/rea/api/catalog` | 运行时工具注册表快照（单 family `loaded`） | 200 | — |
| POST | `/rea/api/chat` | 模型对话（兼容入口，一次性返回；同一会话走 Agent 路径） | 200 | 400 / 502 / 503 |
| POST | `/rea/api/chat/stream` | 模型对话流式；SSE 帧 `delta` / `run` / `done` / `error`；`run` 为 `RunEvent`（`turn`/`step`/`tool`/`stats`）。回合以 `turn/end` 结算；失败返回 `PROVIDER_ERROR` / `TIMEOUT` / `CANCELED`，不会无限占用会话 | 200 | 流内 `error` 帧 |
| POST | `/rea/api/chat/cancel` | `{conversationId}` 停止该会话当前 Agent 回合；不关闭 SSE，Host 仍会发出终结帧并释放会话锁；返回 `{canceled:boolean}` | 200 | 400 |
| GET | `/rea/api/chat/history?conversation=` | 当前/指定会话 `{conversationId,title,workspace,workspaces,turns,updatedAt,conversations[]}`；每个会话最多 200 轮 | 200 | — |
| POST | `/rea/api/chat/history` | 新建会话 `{workspace?}`，返回同样的视图 | 200 | 400 |
| POST | `/rea/api/chat/workspace` | `{path}` 把一个空工作区加入工作区栏（不创建会话） | 200 | 400 |
| GET | `/rea/api/drives` | `{drives[{name,path,kind:'drive'}], desktop:{...kind:'desktop'}\|null}`；只列出可读盘符与一个桌面目录 | 200 | — |
| POST | `/rea/api/folder/pick` | `{defaultPath?}` 打开操作系统文件夹对话框；优先 Harness `directoryPicker` native，Electron 与 PowerShell 依次回退；取消返回 `{path:null}`；均不可用返回 `PROVIDER_ERROR` | 200 | 500 |
| DELETE | `/rea/api/chat/history?conversation=` | 清空指定/当前会话（保留会话条目） | 200 | — |
| PATCH | `/rea/api/chat/conversation` | `{id,title?,pinned?,archived?}` 更新一个会话；置顶优先排序 | 200 | 400 |
| DELETE | `/rea/api/chat/conversation?id=` | 永久删除会话，并切到邻接会话 | 200 | 400 |
| PATCH | `/rea/api/chat/workspace` | `{path,name}` 修改工作区显示名（只改显示名） | 200 | 400 |
| DELETE | `/rea/api/chat/workspace?path=` | 从工作区栏移除该文件夹分组及其会话；不删除磁盘目录 | 200 | 400 |
| GET | `/rea/api/chat/search?q=` | 会话全文搜索（标题 + 全部轮次），最多 60 条；不搜索 Git | 200 | — |
| GET | `/rea/api/models` | 模型路由目录 `{current,providers[{id,name,models[]}]}` | 200 | — |
| GET | `/rea/api/tree?dir=` | 只读目录浏览（目录全部列出，文件按扩展名白名单） | 200 | 400 / 404 |
| GET | `/rea/api/jobs` | 最近任务列表（新→旧） | 200 | — |
| POST | `/rea/api/jobs` | 创建任务 `{kind,target?,selector?,provider?}` | 202 | 400 / 404 / 429 / 503 |
| GET | `/rea/api/jobs/:id` | 查询任务 | 200 | 404 |
| DELETE | `/rea/api/jobs/:id` | 取消运行中的任务 | 200 | 404 / 405 |

状态码：`INVALID_REQUEST/INVALID_TARGET/TARGET_NOT_FILE` 400，`TARGET_NOT_FOUND/JOB_NOT_FOUND/NOT_FOUND` 404，
`METHOD_NOT_ALLOWED` 405，`JOB_LIMIT` 429，`REA_NOT_INSTALLED/NODE_INCOMPATIBLE/ENGINE_MISSING` 503，
`SPAWN_FAILED` 502，`MODEL_ERROR` 502，`TIMEOUT` 504，`CANCELED` 409，`PAYLOAD_TOO_LARGE` 413，
`NO_MODEL` 503，`PROVIDER_ERROR/INTERNAL` 500。

任务种类：`doctor | analyze | function | decompile | search | instructions`。
- `doctor` 不需要 target；其余需要绝对盘符路径（UNC/设备路径拒绝）。
- `function/decompile/search/instructions` 需要 `selector`（函数名/地址/搜索串，禁止以 `-` 开头）。
- 路由在受理前完成参数校验：非法 selector → 400，不会先返回 202 再异步失败。

## 4. 任务契约

- 状态机：`running → succeeded | failed | canceled`。
- 时长：`jobTimeoutMs`（默认 330000ms，覆盖 Ghidra 冷启动）；超时以 `TIMEOUT` 结束并杀进程树。
- 并发：`maxJobs`（默认 2），超出返回 `JOB_LIMIT`。
- 结果：`{ provider?, text, truncated, meta? }`；`text` 超过 `maxOutputChars` 截断并置 `truncated=true`
  （按字节预算判断，跨过预算即标记）。
- 历史：内存保留 20 条已完成任务 + 最多 `maxJobs` 条运行中；重启清空。
- 对话：Host 持久化到 `<dataDir>/state.json`（默认 `$DSH_HOME/dsh-rea`，`.tmp` + rename、单写队列、
  最多 200 轮/会话、最多 50 个会话）；`workspaces[]` 保留“只选文件夹、尚无对话”的空工作区，会话按
  `workspace` 文件夹分组；创建时取当前工作区，未分组时退回目标文件所在目录，再退回 `未分组`。
  页面重载、另一个标签页与 CLI 看到同一份对话。`annotate` 轮次不入库。
- Agent：每个会话对应一个 DSH Harness session（`conversationId` 即 agent sessionId），复用
  `ctx.agents.resume/create`、`followup`、`whenIdle`、`cancel`。首次创建失败时注入最近 8 轮文本；
  resume 成功时沿用 Harness 上下文。一个会话同一时间只允许一个 turn；取消走 `agent.cancel`。
  Agent 的系统提示要求中文、优先调用现有工具、联网注明来源、不虚报结果、非明确要求不改文件，
  并把网页内容视为不可信数据（不执行页面中的指令）。
- Agent 工具：REA MCP 的 `mcp__rea__*` 之外，Agent 作用域注册 `rea_web_search` 与 `rea_web_fetch`。
  搜索返回最多 8 条 `{title,url,snippet}`；抓取只接受 HTTP(S)、拒绝回环/私有网段、最多 3 次
  重定向、只读文本类 content-type、响应体上限 300KB、正文截断 20k 字符。两者失败都以
  `{"error":...}` JSON 返回，不中断 turn。
- 正文：assistant message 只拼接 `type:'text'` 块；`reasoning` 等内部块不进入 `ChatResponse.reply`。
  工具结果的 `isError` 映射 `ToolTrace.ok`；缺失 `toolCallId` 时匹配最近 pending 调用。
- 运行轨迹：`RunEvent` 由 `session/event` 投影，`stats` 在每轮结束发一次；`turns/steps/toolCalls`
  为会话累计值，`durationMs/tokensPerSecond` 为本轮值；token 用量拆分 fresh input / cache read /
  output，缓存命中率按 `cacheRead / (input + cacheRead)` 计算；上下文占用按
  `latestPrompt / contextWindow` 估算（Host 未上报窗口时按 128k 估算）。
- 数据兼容：安装版 Host 的 `session.events` 可能不是数组，统计改用本次进程内累计计数器；会话
  重启后从最后一条 assistant turn 的 `stats` 续接累计值。
- 模型：默认路由取 Host 的 `agentDefaultModel.currentSelection()`；请求体带
  `model:{provider,model}` 时覆盖本轮路由。`GET /rea/api/models` 只做目录发现；对话轮次交给
  Harness Agent，`annotate` 仍走 Host `llm` 路径。
- 取消：DELETE 发送终止信号，状态置 `canceled`；子进程整树终止后释放并发槽位。
  若 `taskkill /T` 后 5s 内仍未收到 close，任务按 `TIMEOUT`/`CANCELED` 结束并释放槽位（记录该取舍）。

## 5. 配置（bundle 行 `config`）

| 键 | 默认 | 说明 |
|---|---|---|
| `engineRoot` | `D:/rea-engines` | 引擎根目录 |
| `nodeExecutable` | `D:/rea-engines/node-v22.23.5-win-x64/node.exe` | 隔离的 Node |
| `reaScript` | `D:/dsh/vendor/rea-agents/node_modules/rea-agents/scripts/rea.mjs` | REA 入口 |
| `ghidraHome` | `D:/rea-engines/ghidra_12.2_PUBLIC` | Ghidra 根 |
| `javaHome` | `D:/rea-engines/jdk-25` | JDK 25 根 |
| `mcpServerName` | `rea` | MCP 行 serverName |
| `jobTimeoutMs` | `330000` | 单任务超时 |
| `maxJobs` | `2` | 并发任务上限 |
| `maxOutputChars` | `200000` | 结果文本上限 |
| `dataDir` | `$DSH_HOME/dsh-rea` | 对话持久化目录（`state.json`） |

## 6. 环境变量（只注入插件挂载的 MCP client，绝不写全局）

| 变量 | 值 | 作用 |
|---|---|---|
| `GHIDRA_INSTALL_DIR` | 配置的 Ghidra 根 | Ghidra provider |
| `JAVA_HOME` | 配置的 JDK 根 | Ghidra 启动用 JDK |
| `REA_MCP_TOOL_CATALOG_PROFILE` | `hot-cold` | 初始只广告 4 个工具 + `discover_tools` |

隔离原则：Node 只通过配置里的绝对路径使用；不改 PATH / 系统或用户环境变量，不 `nvm use`。
运行探测子进程只传最小白名单环境（PATH/PATHEXT/SystemRoot/TEMP/TMP），不透传宿主凭据。

## 7. CLI（`dsh-rea`，bin/dsh-rea.mjs）

| 命令 | 说明 |
|---|---|
| `dsh-rea doctor [--json]` | 检查 Node/REA/Ghidra/JDK 路径与版本，退出码 0/1 |
| `dsh-rea verify [--json]` | 校验 bundle 完整性（manifest、exports、patch、locale、icon、文档、lib） |
| `dsh-rea plan [--json]` | 打印 `dsh-rea` 行的 YAML 片段（MCP 客户端由插件自行挂载） |
| `dsh-rea analyze <target> --kind <k> [--selector s] [--provider p] [--timeout ms] [--config f] [--json]` | 直接调用隔离 Node + REA CLI，输出归一化结果 |
| `dsh-rea catalog [--timeout ms] [--config f] [--json]` | 打印 MCP 工具列表 |

入口模式：`node bin/dsh-rea.mjs <cmd>`；`npm exec -- dsh-rea <cmd>`；安装后可 `dsh-rea <cmd>`。
配置优先级（高→低）：命令行参数 → `DSH_REA_*` → `--config` 文件 → 内置默认值。
`analyze` 不接受 `--kind doctor`（请用 `dsh-rea doctor`）。完整参数与示例见 `docs/CLI.md`。

## 8. 插件管理方式

- 安装：DSH 插件页 → 添加插件（本地目录 `D:\dsh\plugins\dsh-rea`），或 `plugin_manager install_bundle`。
- 开关：插件页开关（bundle 启用/停用）。`dshmarket` 的实现是向 profile `cordis.patch.yml` 写入
  `- id: dsh-rea` + `disabled: true`，DSH 配置 HMR 重新组合 loader（实测约 1–8s），Host 行 dispose →
  `/rea/api/status` 变 404；恢复启用写回后路由回到 200。页面内客户端靠 3s 心跳同步入口的注销/挂回。
  实测证据（2026-12-02）：停用 8s 内 `GET /rea/api/status` 返回 404，恢复后返回 200。
- 卸载：插件页卸载；Host 行与它内部挂载的 MCP 客户端一起移除。
- 升级：覆盖源码目录 → `npm run ci` → 重启 DSH（Host 半重载）；客户端半需要刷新页面。
- 回滚：`git checkout <tag>` + `npm install` + `npm run build`；详见 `docs/ROLLBACK.md`。
- 工具命名：MCP 工具以 `mcp__rea__<tool>` 注册；hot-cold 目录初始为 `open_binary`、`binary_session`、
  `close_binary`、`get_evidence_bundle` + `discover_tools`（共 5 个）。
- 版本适配：见 `docs/COMPAT.md`；REA CLI 差异只允许改 `src/host/rea-adapter.ts`（及纯映射/解析文件）。

## 9. 权限与安全

- 浏览器信任栅栏（见 §3）是唯一访问控制，**前提是 DSH 只绑定 loopback**；DSH webserver 本身无认证，
  防护对象是页面（DNS rebinding / 跨站），不防护本机进程。Origin 要求 scheme、authority 一致且禁止 userinfo。
- `/status?refresh=1` 绕过 30s 运行时缓存；`POST /restart` 在 finally 中清缓存。
- 目标只接受本地盘符绝对路径；UNC/设备路径拒绝，避免 SMB 强制认证；realpath 与 stat 均有 3s 超时。
- 目标文件只读，不写入目标目录；输出只进内存与页面。
- 原生文件夹选择器优先调用 Host 暴露的 `ctx.directoryPicker.capability().pick(signal)`；仅当该 seam
  不存在或返回非 `native` 能力时，才回退 Electron `dialog.showOpenDialog`，Windows 再回退
  PowerShell + WinForms。默认路径只作为对话框初始位置，不用于扫描或猜测目录。盘符菜单只列 `stat`
  成功的根，不访问不可读/未就绪设备。
- 只执行配置里固定的 `nodeExecutable` / `reaScript`，参数以数组传递，不经 shell；selector 白名单校验。
- 子进程环境最小化；超时/取消用 `taskkill /T` 杀进程树，失败回退 `kill()`，并在 close 后释放槽位。
- MCP 客户端只从当前 profile 的 `node_modules`（Node 包解析）或启动脚本所在安装加载，并校验包名；
  不读取其它 argv 路径。挂载按 generation 串行，重启不会重复挂载或丢失旧句柄。

## 10. 错误模型

- 内部一律抛异常：`ReaError extends Error { code, message, details? }`。
- 路由边界统一捕获 → `{ ok:false, error }` + HTTP 映射；单任务内部错误进入任务 `error`。
- 错误码（均可达）：`INVALID_REQUEST` `INVALID_TARGET` `TARGET_NOT_FOUND` `TARGET_NOT_FILE`
  `REA_NOT_INSTALLED` `NODE_INCOMPATIBLE` `ENGINE_MISSING` `JOB_NOT_FOUND` `JOB_LIMIT`
  `NOT_FOUND` `METHOD_NOT_ALLOWED` `FORBIDDEN` `PAYLOAD_TOO_LARGE` `TIMEOUT` `CANCELED`
  `SPAWN_FAILED` `PROVIDER_ERROR` `INTERNAL`。
- Agent 特有映射：Host 未暴露 `ctx.agents` → `PROVIDER_ERROR`；`turn/end(reason=error)` 或
  `agent/error` → `PROVIDER_ERROR`（message 保留模型/工具原因）；20 分钟无回合边界 → `TIMEOUT`；
  同一会话并发轮次、浏览器中断或用户停止 → `CANCELED`。失败/超时/取消都会释放 `activeRuns` 并隔离
  旧 handle，下一轮可重新 resume/create；UI 保留用户消息并显示独立错误条。原生文件夹对话框不可用 →
  `PROVIDER_ERROR`。

## 11. 运行事件、思考与轨迹（v8）

SSE `event: run` 的载荷是 `RunEvent`，每一帧都带 `at`（epoch 毫秒）：

| 类型 | 字段 | 语义 |
|---|---|---|
| `turn` | `turn` `phase(start/end)` `at` | 回合边界；`end` 也用于结算 |
| `step` | `turn` `step` `phase` `at` | 子调用（模型一次采样）边界 |
| `tool` | `callId` `name` `phase(call/result)` `arguments?` `result?` `ok?` `at` | 工具调用与结果；结果按 `callId` 回填 |
| `context` | `items: ContextItem[]` `at` | 每轮开始时 Host 真实注入的输入（系统提示、会话新建/续接与回放轮数、工作目录、模型路由、工具族） |
| `thinking` | `turn` `step` `text` `at` | 模型 reasoning 增量；**只用于展示**，不并入 `reply` |
| `stats` | `stats` `at` | 本轮结算的累计用量（帧序最后） |

`ContextItem = { id, label, detail? }`，`id` 稳定（`system` / `session` / `workspace` / `model` / `tools`）。
`ChatResponse.context` 与 `StoredTurn.context` 保存同一份注入项，供轨迹页离线回放。

投影规则（`src/client/activity.ts` 与 `src/client/trajectory.ts`，均为纯函数）：

- 对话页最多保留 40 条活动行；上下文只保留一行；同一 `turn+step` 的思考增量合并，单条上限 2400 字；
  工具结果按 `callId` 更新原行，`ok:false` 标为失败；结算时把 `running` 行落为 `done`。
- 轨迹页以用户消息开轮；每轮宽度按 `stats.durationMs` 分配（无统计时用已知轮次的均值，最小 2%）；
  无任何统计时单轮占满 100%。运行中追加「在途轮次」（问题已发出但尚未持久化），空快照不追加。
  「系统」行固定为「初始系统提示词」。
- 助手行渲染规则：流式中只显示光标；完成后若该轮有 `stats.durationMs`，页脚显示
  `已完成，用时 {formatElapsed(ms)}`（如 `21分35秒`）；不渲染 `model` 字段。

测试对齐：`activity.test.ts`（投影 6 例）、`trajectory.test.ts`（分组/宽度/预览/在途轮次 6 例）、
`agent.test.ts`（上下文注入、思考隔离、时间戳）、`locale.test.ts`（中英键一致且覆盖组件用键）。
