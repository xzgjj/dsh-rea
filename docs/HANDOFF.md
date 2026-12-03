# dsh-rea 交接文档（HANDOFF，v8.3）

> 给下一个 agent / 维护者。先读本文件，再读 `docs/CONTRACT.md`（v8 契约）、`docs/testing.md`、
> `docs/CLI.md`、`docs/AGENT-DESIGN.md`、`docs/REVIEW-v8.md`、`docs/REVIEW-stage18-provider-*.md`。
> 本文件记录插件如何进入 DSH、哪些契约冻结、当前真实状态、验证方式与已知边界。

## 0. 一句话现状

`dsh-rea` 是 DSH 桌面版（Electron）的 client 插件：Host 半提供 `/rea/api/*`、REA 任务、Harness 对话
与持久化；Client 半在左栏注册「REA 工作台」并渲染整页工作台。

v8.1 形态：对话页左右分栏，右侧约 20% 是分析设置栏；目标路径 / 选择 / 操作 / 分析引擎逐行排列，
底部是紧凑的「运行」小按钮，引擎为下拉（自动判断 / ghidra / ida / hopper / kuna）。运行摘要
（轮次 / 步数 / tok/s / token / 缓存命中 / 上下文）位于 composer 下方，随流式事件刷新；对话页
不提供「清空对话」。轨迹与统计页无 composer、占满内容；轨迹左对齐并用五色角色标签；统计右侧是
「子代理」栏（名称、描述、状态、深度、关闭），空态只显示「暂无子代理。」，轮询失败静默保留快照，
策略固定委派深度 1、最多并行 3。页面每 5s `no-store` 轮询状态，契约自愈并保持 8。
助手正文按 Markdown 渲染并持久化原样文本；整页可拖入任意文件（含 `.exe`），Host 写入
`<dataDir>/imports/` 后把 `@绝对路径` 插入 composer。

`npm run ci`（typecheck + lint + 52 文件 / 418 用例 + coverage + build + verify）全绿；契约版本
`CONTRACT_VERSION = 8`（v8.1 / v8.2 / v8.3 均为增补，不升版本号）。

v8.3（stage-18）新增三件事，均已实测：

- **最近任务有记忆**：终态任务写到 `<dataDir>/jobs.json`（v1，最多 20 条，`.tmp` + rename、
  单写队列、损坏文件隔离为 `jobs.json.corrupt-<ms>`）；Host 重启后 `list` 时回填，重启前处于
  `running` 的任务记为 `failed`（`INTERNAL`，message 含 `restarted`）。
- **provider 可接线**：JADX / Apktool / adb / WABT / IDA / Kuna 六个变量由 `providers.json`
  或进程环境提供，优先级「环境 > 文件 > 行配置」；`REA_*`、`GHIDRA_INSTALL_DIR`、`JAVA_HOME`
  进 MCP 子进程**与** CLI 作业子进程，因此装好后只差一次「重启连接」，不需要重开 DSH 会话。
- **工具目录有格式能力栏**：工具列表下方新增「可解析格式与能力」表（13 行，内置 / 需 provider /
  不支持）与 7 个 provider 的就绪状态；中英对照，窄屏（<900px）退化为单列。

**stage-19（0.2.2）Host 侧加固：** 对话落盘改为元数据 + 每会话 NDJSON（追加 O(新字节)，
预算 200 轮 / 50 会话 / 4 MiB 每会话 / 32 MiB 状态，超长轮次置 `truncated`）；删会话/清空/
移除工作区会释放 Harness 句柄，空闲句柄上限 8（LRU）；统计改游标增量；单回合只读一次 store；
导入单槽 + 分片解码，忙时 429；空补丁 400；SSE 尊重背压。逐项状态见
`docs/AUDIT-LANDING-stage19.md`，三轮 review 见 `docs/REVIEW-stage19-*.md`。

**已实测的事实（2026-12-02）：**

- 插件管理停用 `dsh-rea` 后 `/rea/api/status` 返回 404；重新启用后恢复 200。
- Client 半带 3 秒心跳；页面已加载插件时，入口会在停用/启用后约 3 秒注销/挂回，无需刷新。
- 唯一硬边界：页面加载时插件若处于停用，client 模块不在 boot graph，首次启用仍需刷新一次页面。
- 示例 exe `esbuild.exe` 经桌面实例「概览」分析成功（约 198–213 秒，8413 函数 / 18853 字符串）。
- v5 Agent 实例：多轮记忆、重启续聊、累计统计、MCP 9 次工具调用、在线搜索 + 原文抓取均成功。
- v6/v7 UI 与停止恢复已验收（见 `docs/REVIEW-v8.md` 与历史记录）。
- v8：`npm run ci` 全绿；`GET /rea/api/status` 的 `contractVersion` 已断言为 8；轨迹/对话/统计三页签
  与对话页控件位置由 `components.test.ts`、`trajectory.test.ts` 与契约测试覆盖。
- v8.1 拖拽：页面 `DataTransfer` 模拟拖入 `micro-smoke.exe`，输入框得到
  `@C:\Users\<user>\.dsh\dsh-rea\imports\drea-...-micro-smoke.exe`，磁盘字节为
  `4D-5A-90-00-03-00-00-00-04-00-00-00`；直接 POST 同端点返回 200 且落盘 6 字节。
- v8.1 真实 exe：`samples/micro/micro-2.0.15/micro.exe`（12,882,432 字节）经导入端点写入后，
  源与副本 SHA-256 均为 `77a8b925c885702b5605b4aebb8e77c7b15e5b03beeb14b7aa7e12b2b8d4ef3f`。
- v8.1 Markdown：实机回答渲染出 2 个 `<p>`、3 个 `<li>`、4 个 `<strong>`、1 个 `<code>`，
  `white-space: normal`；截图 `.e2e/v8-markdown.png`、拖拽浮层 `.e2e/v8-drop-overlay.png`。
- v8.1：桌面实机 `Page.reload` 后断言右栏 22%、引擎下拉含五种引擎、轨迹/统计 composer 均为 0、
  统计子代理栏宽 27%；`GET /rea/api/subagents?conversationId=...` 已返回真实 DTO。
  空会话只显示「暂无子代理。」，轮询失败不渲染路由错误；页面 5s `no-store` 轮询状态后契约告警消失。
  右栏「运行」为紧凑按钮（宽度约 88px），composer 下方只有运行摘要，无「清空对话」。
  实测工具回合：运行中 `drea-act-group` 为 `aria-expanded=true`、`正在执行 · 2 条过程 · 用时 4秒`；
  结束后同一组变为 `aria-expanded=false`、`已完成，用时 8秒 · 3 条过程 · 上下文 1 · 工具 2`，
  行数归零；`StoredTurn.activity` 已持久化，重开页仍显示折叠摘要。
- 新增样例 `samples/micro/micro-2.0.15/micro.exe`：12,882,432 B，PE32+ x64，8 节，仅导入
  `kernel32.dll`，38,072 段可打印串；来源与哈希见 `samples/README.md`。
  **REA 概览在本机受限终端被 Windows 原生自检拦下（protected DACL / Win32 5），需从 DSH 桌面
  或普通用户令牌终端重跑；同一文件用 Ghidra 12.2 headless 已解析成功（14,053 函数 / 213,170 符号），
  见 `samples/micro-report.md`。**
- v8.3 provider 实机（2026-12-03）：以下引擎装在 `D:\rea-engines\providers`，并在
  `C:\Users\72440\.dsh\dsh-rea\providers.json` 写好四个绝对路径 ——
  `jadx/jadx-headless-mcp-0.8.0-all.jar`（42.6 MB）、`apktool/apktool_2.12.1.jar` + `apktool.cmd`、
  `platform-tools/adb.exe`（37.0.3）、`wabt/bin`（1.0.42）。用 esbuild 临时打包 `host/providers.ts`
  调 `providerStatuses()` 实测：jadx / apktool / adb / wabt 均 `installed:true, source:file`；
  ghidra / ida / kuna 未配置。`apktool --version` → `2.12.1`，`adb version` → `1.0.41 / 37.0.3`，
  `wat2wasm --version` → `1.0.42`。
- v8.3 provider 生效路径：已有 MCP 子进程（13:36 启动）仍持旧环境，需点一次「重启连接」；二进制
  已在已配置路径上时，后续补装/替换无需重启，REA 每次调用重新探测。
- v8.3 任务记忆：`jobs.test.ts` 用注入 history 复现「重启前 running」，断言回填为 `failed` 且
  message 含 `restarted`；`jobs-store.test.ts` 覆盖缺失 / 损坏 / 版本不符 / 坏行 / 并发写 / 文本截断 6 类。

---

## 1. 本地位置总表

| 东西 | 路径 | 说明 |
|---|---|---|
| 本插件源码 | `D:\dsh\plugins\dsh-rea` | git 仓库；v8 提交见 `git log` |
| stage-18 独立副本 | `D:\dsh\plugins\dsh-rea-stage18` | 分支 `stage-18`；主目录曾被另一会话并发改动时在此开发，合并前以本副本为准 |
| 构建产物 | `D:\dsh\plugins\dsh-rea\lib` | `host/index.js`、`client.js`、`cli.js`；不入库 |
| provider 引擎 | `D:\rea-engines\providers` | `jadx/`、`apktool/`、`platform-tools/`、`wabt/`；v8.3 实装 |
| provider 接线文件 | `C:\Users\72440\.dsh\dsh-rea\providers.json` | 扁平字符串 map；绝对路径；改后点「重启连接」 |
| 任务历史 | `C:\Users\72440\.dsh\dsh-rea\jobs.json` | v8.3 新增；v1，最多 20 条 |
| 桌面 profile | `C:\Users\72440\.dsh\profiles\desktop` | 受保护区；`node_modules\dsh-rea` 为目录 junction |
| 桌面 profile patch | `...\profiles\desktop\cordis.patch.yml` | 改前备份 |
| 临时验证 profile | `C:\Users\72440\.dsh\profiles\rea-e2e` | 与项目 junction；`dataDir` 指向 `.e2e\state` 隔离 |
| 对话状态（桌面） | `C:\Users\72440\.dsh\dsh-rea\state.json` + `conversations\` | 元数据 + 每会话 NDJSON |
| 对话状态（测试） | `D:\dsh\plugins\dsh-rea\.e2e\state\state.json` + `conversations\` | 3081 实例专用，不污染桌面状态 |
| REA 引擎 | `D:\rea-engines` | `ghidra_12.2_PUBLIC`、`jdk-25`、`node-v22.23.5-win-x64` |
| REA CLI 包 | `D:\dsh\vendor\rea-agents\node_modules\rea-agents` | 7.0.0；`rea mcp` 提供 MCP |
| DSH 安装版 | `D:\deepseek_herness\resources\app.asar` | 0.2.2-rc.5，运行时真正加载的版本 |
| 示例 exe（仓库内） | `samples\micro\micro-2.0.15\micro.exe` | 12.3 MB，Go 静态二进制，源码公开 |
| 示例 exe（历史） | `node_modules\@esbuild\win32-x64\esbuild.exe` | 11.7 MB，桌面实例已分析成功 |
| 验证脚本/截图 | `D:\dsh\plugins\dsh-rea\.e2e\` | gitignore；仅本机使用 |
| 通用无工具 Agent | `D:\ai\_my_project\dsh-min-agent` | `src/generic.ts`；无 git，用栈式快照回溯 |

---

## 2. 插件如何出现在左栏

1. `package.json` 声明 `dsh.bundle.patch`、`dsh.client.platform=web`、`exports["./client"]`。
2. `cordis.patch.yml` 插入 `id: dsh-rea` 行，Host 半由 Loader 挂载。
3. DSH Node 半把 `exports["./client"]` 放进 boot graph，页面启动时执行 `lib/client.js`。
4. 入口调用 `window.__ModuleLoader__.load`，返回 `{ inject:['slots','locale'], apply(ctx) }`。
5. `apply` 注册 `main` 页面与 `sidebar.panellist` 左栏行（`id=rea-workbench`、`order=6`）。

**冻结契约：**

| 契约 | 值 |
|---|---|
| client 模块 id | `dsh-rea` |
| main slot | `name:'main'` + `key:'rea-workbench'` |
| 左栏注册 | `id:'rea-workbench'`、`order:6` |
| 路由前缀 | `/rea/api` |
| HTTP 契约版本 | `CONTRACT_VERSION = 8` |
| MCP serverName | `rea`（工具 `mcp__rea__*`） |
| 错误码 | `src/shared/contract.ts` 的 `ERROR_CODES` |

locale 每次 `apply` 使用唯一命名空间 `dsh-rea-<random>`；样式只注入一份 `<style data-dsh-rea>`，
dispose 时移除。不要在模块顶层做副作用。

---

## 3. 行为说明（v8 为准）

- **页签**：一级页签顺序固定，「模型助手」紧接「工具目录」。对话页二级页签「对话 / 轨迹 / 统计」；
  当前项蓝色下划线，整行左对齐。
- **对话页（v8.1）**：两列 `1fr + minmax(232px,20%)`。左列滚动 transcript + composer，composer
  下方是 `drea-run-summary` 运行摘要；右列 `analysisControls` 放目标路径 + 选择、操作、分析引擎下拉，
  底部一个紧凑的「运行」按钮。对话页没有「运行轨迹」摘要行与「清空对话」按钮。
  助手行顶部按 Harness step-summary 形态渲染 `drea-act-group`：运行中默认展开上下文/思考/工具行，
  结算后自动折叠为「已完成，用时 X · N 条过程」，点开才显示明细；`StoredTurn.activity` 让重开页仍可回放。
  引擎选「自动判断」时消息不带 provider，由 Agent 从目录选；选具体引擎才写死。
- **轨迹页（v8.1）**：占满内容区，无 composer；顶部「时长 · 轮次 · 调用 · 子调用」；时间轴按
  `stats.durationMs` 分配宽度；每轮卡片「系统（灰）/ 用户（蓝）/ 上下文（绿）/ 工具（橙）/ 助手（紫）」。
  工具行单行省略号截断，不再把卡片撑高。运行中追加在途轮次（问题发出即出现）。
- **统计页（v8.1）**：左侧用量、最近工具 trace 与对话记录明细；右侧子代理栏显示
  `N/3 运行中`、委派策略、名称/描述/状态/深度/关闭按钮。运行中 3s、空闲 8s 轮询
  `GET /rea/api/subagents`；关闭走 `POST /rea/api/subagents/cancel`。
- **对话流**：SSE `event: run` 投影为内联活动行；`thinking` 只展示、不进回复；工具按 `callId` 回填；
  错误用错误条，停止用中性提示「已停止。」，输入框恢复原文。
- **助手行**：不渲染 model；运行中顶部过程组展开并显示「正在执行 · N 条过程 · 用时 X」；
  结算后自动折叠为「已完成，用时 X · N 条过程」，点开显示上下文/思考/工具明细。
- **工作区**：`☰ 工作区` 覆盖式抽屉；顶部「＋ 新对话」、分组标题右侧「＋」；右键重命名/移除/
  置顶/归档/删除；只搜索对话。
- **文件选择**：路径输入右侧「⇅」列出可读盘符 + 桌面，纵向完整横条；目录选择优先
  `ctx.directoryPicker`，其次 Electron，最后 PowerShell。
- **Agent**：一个插件会话 = 一个 Harness session（`conversationId` 即 `sessionId`）。首轮
  `agents.resume` 失败回退 `agents.create`；跨轮复用 live handle；`turn/end` 结算，`agent/error`
  提前失败，20 分钟 watchdog 兜底。**同会话再次发送为“最新输入抢占”**：先 abort 在跑回合，
  收敛后串行开新回合（不再 409）；失败/超时/取消释放 `activeRuns`，但只有 Harness 报告
  `disposed/error` 的句柄才移除，其余失败仍续接同一会话。系统提示约束子代理委派深度 1、
  最多并行 3，但不修改 DSH 全局容量设置。
- **子代理**：`ctx.get('subagents')` 只经 `src/host/subagents.ts` 投影为 `SubagentView`；列表只读
  `listDescendants`，关闭只调 `interrupt(id,{kind:'user'})`，不把 Harness 对象透给浏览器。
- **上下文注入**：每轮 `context` 帧固定五项（system/session/workspace/model/tools），detail 分别
  为 `rea-workbench`、`新建（回放最近 N 轮）`/`续接 Harness 会话`、cwd/未指定、`provider/model`/
  `Harness 默认`、`REA MCP + rea_web_search / rea_web_fetch`；同一份写进 `ChatResponse.context`。
- **工具**：REA MCP `mcp__rea__*` + agent-scoped `rea_web_search` / `rea_web_fetch`。
- **正文隔离**：assistant 的 reasoning 块不进入回复；只拼接 `type:'text'`。

---

## 4. 配置与数据契约

`cordis.patch.yml` 行：

```yaml
- insert:
    - id: dsh-rea
      name: dsh-rea
      config:
        engineRoot: D:/rea-engines
        nodeExecutable: D:/rea-engines/node-v22.23.5-win-x64/node.exe
        reaScript: D:/dsh/vendor/rea-agents/node_modules/rea-agents/scripts/rea.mjs
        ghidraHome: D:/rea-engines/ghidra_12.2_PUBLIC
        javaHome: D:/rea-engines/jdk-25
        mcpServerName: rea
        jobTimeoutMs: 330000
        maxJobs: 2
        maxOutputChars: 200000
```

Host API（完整表见 `docs/CONTRACT.md` §3）：`status/restart/catalog/models`、`jobs` 增删查、
`chat`、`chat/stream`、`chat/cancel`、`chat/history`、`chat/workspace`、`folder/pick`、`drives`、
`chat/conversation`、`chat/search`、`tree`、`subagents`（GET 列表 / POST cancel）。所有请求过浏览器信任栅栏。

数据：任务历史在内存（20 条 + 运行中），终态视图持久化到 `<dataDir>/jobs.json`（v1、最多 20 条、
每条结果文本最多 4000 字符并标 `truncated`）；provider 接线在 `<dataDir>/providers.json`；
对话持久化到 `<dataDir>/state.json`（元数据，`version: 4`）+ `<dataDir>/conversations/<id>.ndjson`
（一轮一行，追加 O(新字节)）；最多 50 会话、每会话 200 轮、单会话 4 MiB、状态 32 MiB，超长轮次
截断并置 `truncated`；v1/v2/v3 首次加载自动迁移；`workspaceNames`、`pinned`、`archived` 语义不变。

---

## 5. 已实现 / 边界（如实交接）

**已实现：**

- 五页签工作台；对话页「对话 / 轨迹 / 统计」二级页签；独立轨迹页；对话页内联流式与助手页脚。
- SSE 流式、多会话 + workspace 分组、工作区抽屉与右键管理、会话全文搜索、原生文件夹选择、
  盘符纵向菜单、运行/统计明细。
- 模型目录与浏览器级单轮路由；`@` 文件引用；`/` 命令菜单；只读目录选择器。
- REA 任务：六种 kind、并发上限、超时/取消杀进程树、结果截断、最近任务（v8.3 起跨重启记忆）。
- provider 接线：`providers.json` / 进程环境 → MCP 子进程与 CLI 作业子进程；工具目录能力栏显示
  13 行格式与 7 个 provider 的就绪状态。
- 桌面插件启停与 3 秒心跳；契约 v8、路由与 UI 对齐。

**边界：**

1. 页面加载时插件停用 → 首次启用仍需刷新一次（boot graph 固定）。
2. MCP 由 Host 内部挂载（`mcp-mount.ts` 兜底），不额外写 profile MCP 行。
3. 工作区「移除」是逻辑删除，不物理删除目录。
4. 工作区管理是插件内复用 DSH 交互语义，不写 DSH 原生 `workspaceRegistry`。
5. 归档会话保留在列表并带 `🗄` 标记。
6. 受限/沙箱终端里 REA Windows 原生自检会因 protected DACL 失败；示例 exe 分析须从桌面实例或
   普通用户会话发起。Ghidra headless 不受该自检影响（本项目已用它对 micro.exe 做过成功解析）。
7. `docs/CLI.md` 的命令、参数与示例仍需 owner 逐项确认后冻结。
8. 联网搜索复用 360 公开结果页；Agent 被要求用 `rea_web_fetch` 打开权威原文并附 URL。
9. 桌面实例需重启/重载后再验收 Host 改动；`contractVersion` 以实际 `/status` 为准。
10. agent-scoped 工具依赖 `agentCtx.tools.register`；不可用时 Agent 仍可运行，只是没有联网工具。
11. `components.ts` 仍偏大（线程/控件/轨迹/统计/抽屉在一个工厂）；纯函数已拆到
    `activity.ts` / `trajectory.ts` / `subagents.ts`，面板级拆分列为后续任务。
12. 子代理是观察面：只展示 Harness 已创建的子代理，不主动创建、改全局并发或递归策略；
    `supported:false` 时页面明确提示，不伪造空列表。
13. provider 就绪只看配置的路径是否存在，不探测版本、不校验哈希；版本问题由 `rea doctor` 说明。
14. `providers.json` 只接受已知键与绝对路径，未知键显示在 `rejected` 但不进子进程；文件损坏按空处理。
15. 主目录 `D:\dsh\plugins\dsh-rea` 可能被另一会话同时修改；合并本副本前先确认对方已收尾，
    不要直接在主目录工作区重做 stage-18 的改动。

---

## 6. 代码地图

```
src/host/
  index.ts        apply：路由、JobManager、runtime 缓存、restart、chat 依赖、directoryPicker
  routes.ts       handleApi：路由/校验/错误映射（含 run 事件帧与 response.context）
  folder-picker.ts 目录选择：Harness native → Electron → PowerShell
  agent.ts        Harness 装配：resume/create、context/thinking 投影、统计、取消、并发
  subagents.ts    Harness 子代理 → DTO 投影、列表、用户中断（唯一适配层）
  web-tools.ts    agent-scoped 联网工具
  chat.ts         annotate 的 Host llm 路径；普通对话已交由 agent.ts
  history.ts      ConversationStore：元数据 + 每会话 NDJSON、原子写/串行队列、字节预算与压实、v4 迁移、改
                  名/置顶/搜索
  exec.ts         子进程：最小环境、taskkill、超时/取消、字节截断
  jobs.ts         JobManager
  jobs-store.ts   任务历史文件（v1、原子写、单写队列、损坏隔离）
  providers.ts    provider 解析/优先级/就绪状态（providers.json）
  mcp-mount.ts    内部挂载 MCP
  runtime.ts      node/rea/ghidra/java 版本探针
  request-trust.ts 本地页面信任栅栏
  rea-adapter.ts  REA 版本/命令/退出码/mcp 常量
src/client/
  entry.ts        入口：locale 命名空间、样式、mount/unmount、3s 心跳
  components.ts   五页签、二级页签、对话页双栏、轨迹页、统计页 + 子代理栏、抽屉
  activity.ts     对话内活动投影（纯函数）
  trajectory.ts   轨迹分组/宽度/在途轮次（纯函数）
  subagents.ts    composer 归属与子代理排序（纯函数）
  api.ts          fetch 封装
  locale.ts/JSON  扁平词典（zh/en 同键）
  styles.ts       drea-* 样式（白底、无渐变、reduced-motion）
src/shared/       contract.ts、commands.ts、target.ts、result.ts、reply-stream.ts、providers.ts、formats.ts
src/cli/          args/config-load/analyze/catalog/plan/verify/version
test/             真实 HTTP 与子进程集成测试
samples/          README、pe-inventory.mjs、micro 样本（exe/zip 被 gitignore）
```

---

## 7. 构建、测试、验证

```powershell
cd D:\dsh\plugins\dsh-rea-stage18
npm run ci          # ci:typecheck → ci:test（51 文件 / 398 例）→ ci:build → ci:verify
```

- 单测与集成分层、必配用例见 `docs/testing.md`；三轮 review 记录见 `docs/REVIEW-v8.md` 与
  `docs/REVIEW-stage18-provider-{1,2,3}.md`。
- 临时实例：
  ```powershell
  dsh --profile rea-e2e --port 3081 --no-open
  # token 在终端日志；Playwright(channel=msedge) 打开 URL，点左栏「REA 工作台」
  ```
- 桌面实例 API 必须带 `Origin: http://127.0.0.1:<实际端口>`。
- 改 Host 后重载桌面实例：备份 `cordis.patch.yml` → 临时禁用 → 确认 404 → 恢复 → 等 8s →
  确认 `/status` 返回 `contractVersion=8`。

---

## 8. 安全红线

- 桌面 profile 是受保护区：改 `cordis.patch.yml` / `package.json` 前备份。
- 不改用户其它插件的源码或配置；只读参考。
- 不写全局环境变量；Node 只用配置的绝对路径；API 只绑 loopback。
- 信任栅栏、目标路径校验、selector 白名单、子进程最小环境、kill 树不得弱化。
- 提交前必须 `npm run ci` 绿；不提交 `.e2e/` 与 `samples/micro/`。

---

## 9. 已知坑

- HMR 重挂用固定 locale 命名空间会 duplicate → apply 中断、入口消失；必须唯一命名空间。
- 插件路由必须自带信任栅栏；DSH 只保护 `/api`。
- 413 不能先 destroy 再回包，否则客户端收 ECONNRESET。
- MCP 挂载按 generation 串行，避免重复挂载/旧句柄丢失。
- MCP 握手超时后关闭 stdin，异步补发帧可能触发 `ERR_STREAM_WRITE_AFTER_END`；`send` 必须做
  可写性判断，fixture 也要监听 stdout error。
- 目录选择不要只 `require('electron')`：安装版 Desktop 的 Host 是 Node Host，取不到 Electron
  `dialog`；先走 `ctx.directoryPicker`。
- 轨迹宽度不要另造算法：只允许 `assignWidths` 一条路径（均值兜底、最小 2%），否则两套口径漂移。
- 在途轮次不要以「有没有正文」作为出现条件；问题发出后就要出现，否则轨迹页会短暂空白。

---

## 10. 接手第一步

1. `git status` 干净，`npm run ci` 绿。
2. 确认桌面插件启用；刷新页面验证左栏入口。
3. 停用 3s → 入口消失；启用 3s → 出现。
4. 打开工作台：切「对话 / 轨迹 / 统计」，确认右侧设置栏只在对话页、引擎为下拉；轨迹/统计无
   composer；统计右侧有子代理栏。发一条消息看内联活动与页脚。
5. 用 `samples/micro/micro-2.0.15/micro.exe` 从桌面实例跑一次「概览」，确认状态到 `succeeded`。
6. 打开「工具目录」，确认底部能力栏 13 行、`providers.json` 里配好的 provider 显示「可用」；
   把某个路径改错后点「重启连接」，同一行应变「已配置，文件缺失」。
7. 重启 DSH 后回到「REA 工作台 → 对话」，确认「最近任务」仍列出上次的终态任务；重启时在跑的
   那条应显示 `failed` 且说明重启。
8. 改契约前先同步 `docs/CONTRACT.md` 与 `src/shared/contract.ts`，再跑 CI；CLI 改动同步 `docs/CLI.md`
   并让 owner 确认。




