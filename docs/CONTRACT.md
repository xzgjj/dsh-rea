# dsh-rea 接口契约（v4，2026-12-02 定稿）

本文件是插件对外接口的契约来源。实现、CLI、UI 与测试必须与本文件一致；变更契约先改本文件。
契约版本常量 `CONTRACT_VERSION`（当前 4）随 `/rea/api/status.contractVersion` 暴露；UI 依赖的 DTO
字段定义在 `src/shared/contract.ts`，两处必须同步。

v3 变更（保留）：新增 `GET /rea/api/models`；`POST /rea/api/chat/history` 新建会话；
`GET|DELETE /rea/api/chat/history` 支持 `?conversation=`；`ChatRequest` 增加 `conversationId` 与
`model`（单轮模型路由覆盖），`ChatHistoryView` 变成「当前会话 + 会话摘要列表」；新增 `@` 文件引用。

v4 变更：新增「模型助手」页签；工作区入口上移到页签行并使用覆盖式抽屉；删除 composer 下方
「文件 / 计划」按钮；工作区显示名改为 `basename(path)` 或自定义名称；新增会话/工作区右键管理、
会话全文搜索与 Git 搜索。`ConversationSummary` 增加 `workspaceName/pinned/archived`，
`ChatHistoryView` 同步；新增 `PATCH|DELETE /rea/api/chat/conversation`、
`PATCH|DELETE /rea/api/chat/workspace`、`GET /rea/api/chat/search`、`GET /rea/api/git/search`。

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
| 对话（默认页） | 对话占主宽 + 右侧 296px 控件栏；composer 支持 `/` 菜单和 `@` 文件引用，下方不再有「文件 / 计划」按钮 | `GET /rea/api/models`、chat history、tree、jobs |
| 工作区抽屉 | 文件夹按 `workspaceName` 显示；搜索框支持「对话 / Git」切换；文件夹与会话均可右键重命名、删除，会话另可置顶、归档 | search、workspace、conversation 接口 |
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
| POST | `/rea/api/chat` | 模型对话（兼容入口，一次性返回） | 200 | 400 / 502 / 503 |
| POST | `/rea/api/chat/stream` | 模型对话流式：SSE 帧 `delta` / `done` / `error` | 200 | 流内 `error` 帧 |
| GET | `/rea/api/chat/history?conversation=` | 当前/指定会话 `{conversationId,title,workspace,turns,updatedAt,conversations[]}`；每个会话最多 200 轮 | 200 | — |
| POST | `/rea/api/chat/history` | 新建会话 `{workspace?}`，返回同样的视图 | 200 | 400 |
| DELETE | `/rea/api/chat/history?conversation=` | 清空指定/当前会话（保留会话条目） | 200 | — |
| PATCH | `/rea/api/chat/conversation` | `{id,title?,pinned?,archived?}` 更新一个会话；置顶优先排序 | 200 | 400 |
| DELETE | `/rea/api/chat/conversation?id=` | 永久删除会话，并切到邻接会话 | 200 | 400 |
| PATCH | `/rea/api/chat/workspace` | `{path,name}` 修改工作区显示名（只改显示名） | 200 | 400 |
| DELETE | `/rea/api/chat/workspace?path=` | 从工作区栏移除该文件夹分组及其会话；不删除磁盘目录 | 200 | 400 |
| GET | `/rea/api/chat/search?q=` | 会话全文搜索（标题 + 全部轮次），最多 60 条 | 200 | — |
| GET | `/rea/api/git/search?dir=&q=` | 在 `dir` 内执行 `git grep -n -I -F`，最多 60 条；非仓库返回空 | 200 | 400 / 404 / 504 |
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
  最多 200 轮/会话、最多 50 个会话）；会话按 `workspace` 文件夹分组，创建时取当前目标所在目录，
  未指定时归入 `未分组`；页面重载、另一个标签页与 CLI 看到同一份对话。`annotate` 轮次不入库。
- 模型：默认路由取 Host 的 `agentDefaultModel.currentSelection()`；请求体带
  `model:{provider,model}` 时覆盖本轮路由。`GET /rea/api/models` 只做目录发现，实际调用仍由
  `llm.prepareCall` 校验，非法路由映射为 `MODEL_ERROR`。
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
