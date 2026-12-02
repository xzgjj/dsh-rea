# dsh-rea 交接文档（HANDOFF）

> 交给下一个 agent / 下一位维护者。先读本文件，再读 `docs/CONTRACT.md`、`docs/WORKBENCH-DESIGN.md`、`docs/WORKBENCH-CHAT-UX.md`。
> 本文件记录：插件在 DSH 里"为什么能出现在左上角"、与 DSH 插件管理/宿主如何解耦、哪些契约冻结不能动、本地所有相关项目的位置、当前真实状态与未完成事项。

---

## 0. 一句话现状

`dsh-rea` 是 **DSH 桌面版（Electron）的插件 bundle**：Host 半提供 `/rea/api/*`、REA 任务执行、模型对话与对话持久化；Client 半在左栏注册「REA 工作台」入口并渲染整页工作台（左侧整宽对话 + 右侧控件栏 + 任务/引擎/工具分页）。
CI（typecheck + 147? tests + build + verify）当前全绿（以 `npm run ci` 实测为准）。最近一次实测：真实模型对话、规划、注释、斜杠菜单、HMR 重建后入口存活均通过。

**最重要的现状事实（已实测，2026-12-02）：**

- 通过 DSH 插件管理**停用** `dsh-rea` → Host 路由立即 404（`/rea/api/status` HTTP 404），说明宿主确实 dispose 了插件。
- 重新**启用** → Host 路由恢复 200。
- Client 半在最新构建里带 **3 秒心跳**：`/rea/api/status` 失败 → 注销左栏入口与页面；恢复 → 重新注册。因此**页面已加载插件的前提下**，开关插件会在约 3 秒内让左栏入口消失/出现，不需要刷新、不需要重启 DSH。
- 唯一硬边界：如果**页面加载时插件是停用的**，client 模块不在 boot graph 里，第一次启用仍需要刷新一次页面（DSH 客户端模块图在页面加载时固定）。这与 DSH 对其它 client 插件的行为一致。
- 用户此前测到"开关无效/要重启"，是因为当时页面加载的是旧构建（无心跳 + locale 重挂 bug）。最新构建已修，需刷新一次页面后复测。

---

## 1. 本地位置总表

| 东西 | 路径 | 说明 |
|---|---|---|
| 本插件源码 | `D:\dsh\plugins\dsh-rea` | git 仓库；tag `stage-0 … stage-12` |
| 插件构建产物 | `D:\dsh\plugins\dsh-rea\lib` | `host/index.js`、`client.js`、`cli.js`；不入库 |
| 桌面 profile | `C:\Users\72440\.dsh\profiles\desktop` | **受保护区**；`package.json` 里 `dsh-rea: link:D:/dsh/plugins/dsh-rea` |
| 桌面 profile patch | `...\profiles\desktop\cordis.patch.yml` | MCP 行、权限、模型等；**改前备份 + guard** |
| 桌面 profile 备份 | `D:\dsh\scripts\backups\desktop-profile-20261202-114204-pre-rea` | 接入 dsh-rea 前整目录备份 |
| 临时验证 profile | `C:\Users\72440\.dsh\profiles\rea-e2e` | 用于真实浏览器验证，未在用户桌面生效 |
| REA 引擎 | `D:\rea-engines` | `ghidra_12.2_PUBLIC`、`jdk-25`、`node-v22.23.5-win-x64` |
| REA CLI 包 | `D:\dsh\vendor\rea-agents\node_modules\rea-agents` | 7.0.0，`scripts/rea.mjs`；`rea mcp` 提供 MCP |
| DSH 源码树 | `D:\dsh\deepseek-harness` | 可读源码（packages/…），用于学习客户端 slot/命令/loader |
| DSH 安装版（桌面 App） | `D:\deepseek_herness\resources\app.asar` | 二进制 asar；运行时真正加载的是它 |
| 自媒体工作台（参考实现） | `C:\Users\72440\.dsh\profiles\desktop\node_modules\dsh-media-desk` | `src/ai.js` 是"插件直接调 llm + 自定义聊天"的范本 |
| 设计工作台插件 | `...\node_modules\dsh-design-workbench`、`...\dsh-design-workspace` | 同目录；可参考左侧入口/页面注册 |
| drawai | `...\node_modules\dsh-drawai` | 同目录 |
| 回合结束通知 | `...\node_modules\dsh-turn-ding`（link `D:/ai_project/plugins/dsh-turn-ding`） | 参考它的插件管理/开关行为 |
| 插件日志/截图 | `D:\dsh\plugins\dsh-rea\.e2e\`（gitignore） | `web.log`、`chat-v3.png`、`check-*.py` |
| 本项目文档 | `D:\dsh\plugins\dsh-rea\docs` | CONTRACT / COMPAT / WORKBENCH-DESIGN / WORKBENCH-CHAT-UX / CLI / ROLLBACK / DETAIL |

---

## 2. 插件为什么能出现在左上角（机制与契约）

DSH 的 client 插件机制（桌面版）：

1. 插件包 `package.json` 声明：
   ```json
   "dsh": {
     "bundle": { "patch": "./cordis.patch.yml" },
     "client": { "platform": "web", "immediately": true, "inject": ["@deepseek-ai/dsh-client-ui-sidebar"] }
   },
   "exports": { ".": "./lib/host/index.js", "./client": "./lib/client.js" }
   ```
2. Host 半的 `cordis.patch.yml` 插入一行（`id: dsh-rea`，config 见 §4）。
3. DSH Node 半扫描启用行里的 web 包，把 `exports["./client"]` 打进 **boot graph**（`window.__DSH_BOOT__`），页面启动时执行 `lib/client.js`。
4. 我们的 client 入口调用 `window.__ModuleLoader__.load({id:'dsh-rea', factory})`，返回 `{ inject: ['slots','locale'], apply(ctx) }`。
5. `apply` 里向 slot 注册：
   - `main`：`{ name:'main', key:'rea-workbench' }` → 整页面板；
   - `sidebar.panellist`：`{ name:'sidebar.panellist', id:'rea-workbench', order:6, label, locale }` → 左栏入口。
   点击左栏行由侧栏 `selectPanel('rea-workbench')` 切到同名 main 面板。

**冻结契约（其它 agent 不要改）：**

| 契约 | 值 | 为什么不能动 |
|---|---|---|
| client 模块 id | `dsh-rea` | boot graph 行 id、HMR 重载按它匹配 |
| main slot 注册 | `name:'main'` + `key:'rea-workbench'` | 与左栏 id 绑定，改任一边即断链 |
| 左栏注册 | `id:'rea-workbench'`、`order:6` | 用户已接受的位置；order 影响排序 |
| 路由前缀 | `/rea/api` | UI/CLI/测试共用；改前缀必须同步 contractVersion |
| HTTP 契约版本 | `CONTRACT_VERSION = 3` | 页面与 Host 的兼容判断 |
| 配置键 | `engineRoot/nodeExecutable/reaScript/ghidraHome/javaHome/mcpServerName/jobTimeoutMs/maxJobs/maxOutputChars` | `cordis.patch.yml` 与 CLI 共用 |
| MCP serverName | `rea` | 工具名 `mcp__rea__*`，与其它 MCP 一致 |
| 错误码 | `src/shared/contract.ts` 的 `ERROR_CODES` | 文档 §10 与测试按它对齐 |

**HMR / locale 约定（踩过坑）：**

- client-hmr 重载 = dispose 旧 fiber → 重新 apply。apply 里若用固定 locale 命名空间会 duplicate 抛错 → 入口消失、标签变 `chat.title`。
- 现方案：每次 apply 用唯一命名空间 `dsh-rea-<random>`，`ctx.locale.register(namespace,…)` 后 `bind(namespace)`；左栏 `locale` 用同一命名空间。
- 任何"只在 apply 时执行一次"的注册都必须是幂等或每次挂载重建的；不要在模块顶层做副作用。
- 样式只注入一次 `<style data-dsh-rea>`，dispose 时移除；slot 注册用 `ctx.slots.inject(...)` 返回的 disposer 管理。

---

## 3. 与 DSH 插件管理（解耦与联动）

- **Host 半**：随 bundle 启用/停用即时生效（Loader dispose row）；实测停用后 `/rea/api/*` 立即 404，启用后恢复 200。MCP 行也是 Host 侧，因此"工具"类能力即时生效。
- **Client 半**：是否加载由页面 boot graph 决定；已加载后：
  - 我们的 `master` 心跳每 3s 请求 `/rea/api/status`；
  - 失败 → `unmount()`（注销 main + sidebar）；
  - 成功 → `mount()`（重新注册）。
  这样在页面已加载插件时，**停用→入口约 3s 内消失；启用→约 3s 内出现**，不需要刷新/重启。
- **首启边界**：页面加载时插件若为停用，client 模块未加载，必须先刷新一次页面。不要试图在 Host 侧"唤醒"未加载的 client 模块（DSH boot graph 固定，HMR 只重载已在图里的插件）。
- **MCP 的独立接入（尚未在 profile 落地）**：桌面 profile 应像 stock-scanner 一样加一条 `mcp-client` 行（见 `docs/WORKBENCH-DESIGN.md` §3.1），这样任意对话可用 `mcp__rea__*`，与工作台插件解耦。加行属 profile 受保护区，需备份 +guard + 重启一次 DSH。
- **不要**再引入"自己挂载 mcp-client"作为主路径：Host 已有 `mountMcpClient` 兜底，但正常路径应是 profile 的 MCP 行；工作台内部挂载检测到同名 server 会跳过（`mcp-mount.ts` `hasExternalRow`）。

---

## 4. 插件配置与数据契约

`cordis.patch.yml` 行（唯一）：

```yaml
- insert:
    - id: dsh-rea
      name: dsh-rea            # 或包的导出名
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

Host API（详见 `docs/CONTRACT.md` v3）：`GET /status?refresh=1`、`POST /restart`、`GET /catalog`、
`GET /models`、`GET/POST /jobs`、`GET/DELETE /jobs/:id`、`POST /chat`、`POST /chat/stream`（SSE）、
`GET/POST /chat/history`、`DELETE /chat/history`（均支持 `?conversation=`）、`GET /tree?dir=`。
所有请求过浏览器信任栅栏（loopback Host、Origin 同源、cross-site 拒绝）。

数据：任务历史在内存（20 条 + 运行中）；对话持久化到 `$DSH_HOME/dsh-rea/state.json`
（最多 50 个会话、每会话 200 轮，`.tmp` + rename、单写队列），会话按 workspace 文件夹分组，
页面重载与多标签共享。

---

## 5. 当前已实现 / 未实现（必须如实交接）

**已实现并实测（2026-12-02 v3）：**

- 左栏入口 + 整页工作台；分页：对话 / 最近任务 / 引擎与运行时 / 工具目录；标题居中、说明文案已删。
- 对话页布局：默认折叠（38px）的「工作区」栏（展开 236px，按文件夹分组会话、可新建/切换）+
  中间整宽对话 + 右侧 296px 控件栏；对话栏仍占主要宽度（实测 72%）。
- 模型对话：`POST /rea/api/chat`（兼容）+ `POST /rea/api/chat/stream`（SSE `delta/done/error`）；
  默认复用 DSH `llm` 当前选择，也支持单轮 `model` 覆盖。
- 模型助手：`GET /rea/api/models` 返回提供方/模型目录；「当前目录」旁的弹窗可选择并保存在本机，
  之后每轮请求携带该路由。
- 对话持久化：`ConversationStore` 写 `state.json`；多会话、workspace 分组；刷新后历史仍在；
  `DELETE /chat/history` 清空当前会话。
- `@` 文件引用：输入 `@` 弹出当前目标目录文件列表，选中插入 `@路径`；「文件」按钮复用同一目录选择器。
- 文件选择：`GET /rea/api/tree?dir=` 只读目录浏览（扩展名白名单、300 条上限、跳过 `$` 目录）；
  弹窗路径框回车可跳转任意盘符。
- 任务执行：隔离 Node + REA CLI，超时/取消杀进程树，结果截断；真实 `C:\msys64\usr\bin\ls.exe`
  跑「概览」45s 成功（Ghidra 12.2 / JDK 25）。
- 斜杠菜单 `/`：文件、目标、计划 + 5 个 REA 操作；计划模式只出计划不执行。
- 官方启停：dshmarket 写 `- id: dsh-rea` + `disabled: true` 到 profile patch，HMR 重组 loader，
  实测 8s 内 `/rea/api/status` 404、恢复后 200；客户端 3s 心跳同步入口注销/挂回。

**未实现 / 边界：**

1. 页面加载时插件处于停用 → 首次启用仍需刷新一次（DSH 客户端模块图 boot 固定）。
2. MCP 仍由 Host 半内部 `ctx.plugin` 挂载（桌面 profile 的 mcp-client Loader 行被官方禁用），
   不额外加 profile MCP 行；`mcp__rea__*` 工具由内部挂载提供。
3. CLI/契约文档已按 v3 更新，仍需 owner 逐项确认后才算冻结。
4. 三份文档（CONTRACT/testing/HANDOFF）已同步；WORKBENCH-CHAT-UX 保留为设计参考。

---

## 6. 代码地图

```
src/host/
  index.ts        apply：注册 /rea/api、JobManager、runtime 缓存、restart 串行、chat 依赖注入
  routes.ts       handleApi：路由/校验/错误映射（status/catalog/chat/chat-stream/history/tree/jobs/restart）
  chat.ts         runChat：llm.prepareCall + 流式 hooks + JSON 解析 + ops 校验（唯一模型入口）
  history.ts      ConversationStore：state.json 原子写、串行队列、200 轮上限
  exec.ts         子进程执行：最小环境、taskkill、超时/取消、字节截断
  jobs.ts         JobManager：并发/超时/取消/历史裁剪
  mcp-mount.ts    兜底：从 profile/安装树解析 mcp-client 并 ctx.plugin，generation 防重复
  runtime.ts      探针：node/rea/ghidra/java 版本与兼容
  request-trust.ts 本地页面信任栅栏
  rea-adapter.ts  REA 版本/命令/退出码/mcp 常量（升级只改这里）
src/client/
  entry.ts        client 入口：locale 命名空间、样式、mount/unmount、3s 心跳
  components.ts   页面：分页、整宽对话 + 右侧控件栏、文件弹窗、任务卡、引擎、工具目录
  api.ts          fetch 封装（含 chat/chatStream/history/tree）
  locale.ts/JSON  扁平词典（locale 服务只认扁平 key）
  styles.ts       drea-* 样式
src/shared/       contract.ts（DTO/错误码/版本）、commands.ts、target.ts、result.ts、reply-stream.ts
test/http.integration.test.ts  真实 HTTP：403/413/405/400/status
```

---

## 7. 构建、测试、验证（按用户流程）

```powershell
cd D:\dsh\plugins\dsh-rea
npm run ci          # typecheck → vitest → build → verify（必须绿）
git tag stage-N
```

- 单测覆盖：routes、chat（fake llm）、exec、jobs、adapter、target、request-trust、client locale/render/entry。
- 集成：`test/http.integration.test.ts`（真 http server）。
- 端到端（临时 profile）：
  ```powershell
  Remove-Item Env:DSH_PROFILE, Env:DSH_PROFILE_DIR -ErrorAction SilentlyContinue
  dsh --profile rea-e2e --port 0 --no-open
  # 用 Playwright(channel=msedge) 打开 URL，点左栏「REA 工作台」
  ```
  脚本样例在 `.e2e/check-chat2.py`、`.e2e/check-hmr2.py`。
- HMR 回归：页面打开时跑 `npm run build`，确认入口不消失、标签仍中文（验证 locale 唯一命名空间）。
- 真机桌面：插件管理开关后 3s 内入口消失/出现；Host 路由 404↔200。

---

## 8. 安全与红线

- 桌面 profile 是受保护区：改 `cordis.patch.yml`/package.json 前备份，改后跑
  `node D:\ai_project\scripts\dsh-profile-guard.mjs --profile desktop`（当前 guard 有既存 C9 失败，需先判断基线）。
- 不要改用户其它插件（media-desk / design-workbench / drawai / turn-ding）的源码或配置；只读参考。
- 不要往全局环境写变量；Node 只走配置里的绝对路径；MCP/API 只绑 loopback。
- `/rea/api` 的信任栅栏、目标路径校验（拒绝 UNC/设备路径）、selector 白名单、子进程最小环境、kill 树，都已有实现与测试，不要弱化。
- 提交前必须 `npm run ci` 绿；不要提交 `.e2e/`（已在 .gitignore）。

---

## 9. 已知坑（都在 `.learnings/LEARNINGS.md`）

- LRN-014：HMR 重挂时固定 locale 命名空间会 duplicate → apply 中断 → 入口消失、标签成 key。用唯一命名空间。
- LRN-010：插件路由必须自带信任栅栏；DSH 只保护 `/api`。
- LRN-011：413 不能先 destroy 再回包，否则客户端收 ECONNRESET。
- LRN-012：MCP 挂载要按 generation 串行，避免重复挂载/旧句柄丢失。
- LRN-013：`/status?refresh=1` 强制刷新运行时缓存；restart 在 finally 清缓存。

---

## 10. 给接手者的第一步（Checklist）

1. `git -C D:\dsh\plugins\dsh-rea status` 干净、`npm run ci` 绿。
2. 确认桌面 DSH 里插件状态为启用；刷新一次页面，验证左栏入口。
3. 在插件管理停用 3s → 入口消失；启用 3s → 出现；记录结果。
4. `POST /rea/api/chat`（真实消息）确认模型可用；用 5 个 REA 操作之一跑一个真实目标（建议先 `doctor`，再挑一个小 exe 做 analyze）。
5. 按 §5 完成布局收尾 + 端到端验收，再继续持久化/流式/文件选择/MCP 行。
6. 每次提交跑 CI、打 tag、更新 `docs/CONTRACT.md` 与 `docs/WORKBENCH-CHAT-UX.md`，避免漂移。
