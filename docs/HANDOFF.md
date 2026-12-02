# dsh-rea 交接文档（HANDOFF）

> 给下一个 agent / 维护者。先读本文件，再读 `docs/CONTRACT.md`、`docs/testing.md`、`docs/CLI.md`。
> 本文件记录插件如何进入 DSH、哪些契约冻结、当前真实状态、验证方式与已知边界。

## 0. 一句话现状

`dsh-rea` 是 DSH 桌面版（Electron）的 client 插件：Host 半提供 `/rea/api/*`、REA 任务、模型对话与
持久化；Client 半在左栏注册「REA 工作台」并渲染整页工作台。v4 页签为
「对话 / 最近任务 / 引擎与运行时 / 工具目录 / 模型助手」，工作区入口位于页签行最左，以覆盖式抽屉
展开，不压缩对话宽度。`npm run ci`（typecheck + 31 文件 / 182 用例 + build + verify）全绿；
桌面实例 `/rea/api/status` 已确认 `contractVersion=4`。

**已实测的事实（2026-12-02）：**

- 插件管理停用 `dsh-rea` 后 `/rea/api/status` 返回 404；重新启用后恢复 200。
- Client 半带 3 秒心跳；页面已加载插件时，入口会在停用/启用后约 3 秒注销/挂回，无需刷新。
- 唯一硬边界：页面加载时插件若处于停用，client 模块不在 boot graph，首次启用仍需刷新一次页面。
- 示例 exe `esbuild.exe` 经桌面实例「概览」分析成功（约 198–213 秒，8413 函数 / 18853 字符串）。

---

## 1. 本地位置总表

| 东西 | 路径 | 说明 |
|---|---|---|
| 本插件源码 | `D:\dsh\plugins\dsh-rea` | git 仓库；v3 提交 `554a9f1` |
| 构建产物 | `D:\dsh\plugins\dsh-rea\lib` | `host/index.js`、`client.js`、`cli.js`；不入库 |
| 桌面 profile | `C:\Users\72440\.dsh\profiles\desktop` | 受保护区；`node_modules\dsh-rea` 为目录 junction |
| 桌面 profile patch | `...\profiles\desktop\cordis.patch.yml` | 改前备份；v4 重载备份 `.bak-20261202-pre-v4-reload` |
| 临时验证 profile | `C:\Users\72440\.dsh\profiles\rea-e2e` | 与项目 junction；用于 Playwright 验收 |
| 对话状态 | `C:\Users\72440\.dsh\dsh-rea\state.json` | v3 结构；桌面与临时实例共用 |
| REA 引擎 | `D:\rea-engines` | `ghidra_12.2_PUBLIC`、`jdk-25`、`node-v22.23.5-win-x64` |
| REA CLI 包 | `D:\dsh\vendor\rea-agents\node_modules\rea-agents` | 7.0.0；`rea mcp` 提供 MCP |
| DSH 安装版 | `D:\deepseek_herness\resources\app.asar` | 0.2.2-rc.5，运行时真正加载的版本 |
| DSH 源码树 | `D:\dsh\deepseek-harness` | 0.1.0-rc.5，仅作参考 |
| 示例 exe | `node_modules\@esbuild\win32-x64\esbuild.exe` | 11.7 MB，仓库内可直接演示 |
| 验证脚本/截图 | `D:\dsh\plugins\dsh-rea\.e2e\` | gitignore；仅本机使用 |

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
| HTTP 契约版本 | `CONTRACT_VERSION = 4` |
| MCP serverName | `rea`（工具 `mcp__rea__*`） |
| 错误码 | `src/shared/contract.ts` 的 `ERROR_CODES` |

locale 每次 `apply` 使用唯一命名空间 `dsh-rea-<random>`；样式只注入一份 `<style data-dsh-rea>`，
dispose 时移除。不要在模块顶层做副作用。

---

## 3. v4 行为说明

- **页签**：顺序固定；「模型助手」紧接「工具目录」。
- **工作区入口**：`☰ 工作区` 绝对定位在页签行左端；抽屉 `position:absolute` 覆盖内容区，
  宽度 `min(286px,86vw)`，背景遮罩点击关闭；对话列宽不变。
- **工作区显示名**：`basename(path)` 或用户自定义名；抽屉只显示名称，不显示磁盘路径。
- **右键管理**：
  - 文件夹：重命名显示名、从工作区移除（逻辑删除，不删磁盘目录）。
  - 会话：置顶/取消置顶、重命名、归档/取消归档、删除（物理删除该会话记录）。
  - 菜单与确认弹窗均为自绘；成功后关闭遮罩，失败在原位显示错误。
- **搜索**：抽屉搜索框可切「对话 / Git」。对话搜索标题 + 全部轮次；Git 搜索在目标目录执行
  `git grep -n -I -F`，结果展示 `文件:行`。非 Git 目录返回空，不报错。
- **模型助手**：读取 Host 模型目录，选择提供方/模型后保存在当前浏览器路由（不写 Host 全局），
  之后每轮请求携带该路由；「跟随 Harness 默认」清除覆盖。
- **composer**：仅保留 `/` 菜单与 `@` 文件引用；「文件 / 计划」按钮已删除，功能仍可通过 `/` 调用。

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
`chat`、`chat/stream`、`chat/history`、`chat/conversation`（PATCH/DELETE）、
`chat/workspace`（PATCH/DELETE）、`chat/search`、`git/search`、`tree`。
所有请求过浏览器信任栅栏（loopback、Origin 同源、cross-site 拒绝）。

数据：任务历史在内存（20 条 + 运行中）；对话持久化到 `<dataDir>/state.json`
（最多 50 会话、每会话 200 轮，`.tmp` + rename、单写队列）。v1/v2 状态自动迁移到 v3；
`workspaceNames` 保存自定义显示名；`pinned` 优先排序；`archived` 是可见标记，不隐藏。

---

## 5. 已实现 / 边界（如实交接）

**已实现：**

- 五页签工作台；对话 + 296px 控件栏；SSE 流式；多会话 + workspace 分组。
- 工作区抽屉、文件夹/会话右键管理、会话全文搜索、Git 搜索。
- 模型目录与浏览器级单轮路由；`@` 文件引用；`/` 命令菜单；只读目录选择器。
- REA 任务：六种 kind、并发上限、超时/取消杀进程树、结果截断、最近任务。
- 桌面插件启停与 3 秒心跳；v4 契约、路由与 UI 对齐。

**边界：**

1. 页面加载时插件停用 → 首次启用仍需刷新一次（boot graph 固定）。
2. MCP 由 Host 内部挂载（`mcp-mount.ts` 兜底），不额外写 profile MCP 行。
3. 工作区「移除」是逻辑删除，不物理删除目录。
4. 工作区管理是**插件内复用 DSH 的交互语义**：按 workspace 路径分组、`basename` 显示、右键
   重命名/移除、会话置顶/重命名/归档/删除；不写 DSH 原生 `workspaceRegistry`，因为本插件的
   会话是 `state.json` 里的自有记录，不是 DSH 原生 session，不能直接 `attachSession`。
5. 归档会话保留在列表并带 `🗄` 标记，便于取消归档。
6. 受限/沙箱终端里 REA Windows 原生自检会因 protected DACL 失败；示例 exe 分析须从桌面实例或
   普通用户会话发起。
7. CLI 行为未变；`docs/CLI.md` 的命令、参数与示例仍需 owner 逐项确认后冻结。

---

## 6. 代码地图

```
src/host/
  index.ts        apply：路由、JobManager、runtime 缓存、restart、chat 依赖、searchGit
  routes.ts       handleApi：路由/校验/错误映射（含 v4 conversation/workspace/search）
  chat.ts         runChat：prepareCall + 流式 hooks + JSON 解析 + ops 校验（唯一模型入口）
  history.ts      ConversationStore：state v3、原子写、串行队列、改名/置顶/归档/搜索
  exec.ts         子进程：最小环境、taskkill、超时/取消、字节截断
  jobs.ts         JobManager：并发/超时/取消/历史裁剪
  mcp-mount.ts    内部挂载 MCP，generation 防重复
  runtime.ts      node/rea/ghidra/java 版本探针
  request-trust.ts 本地页面信任栅栏
  rea-adapter.ts  REA 版本/命令/退出码/mcp 常量
src/client/
  entry.ts        入口：locale 命名空间、样式、mount/unmount、3s 心跳
  components.ts   五页签、对话+控件栏、抽屉、右键菜单/弹窗、文件选择
  api.ts          fetch 封装（含 v4 会话/工作区/搜索）
  locale.ts/JSON  扁平词典
  styles.ts       drea-* 样式与动画（白底、无渐变、reduced-motion）
src/shared/       contract.ts、commands.ts、target.ts、result.ts、reply-stream.ts
src/cli/          args/config-load/analyze/catalog/plan/verify/version
test/             真实 HTTP 与子进程集成测试
```

---

## 7. 构建、测试、验证

```powershell
cd D:\dsh\plugins\dsh-rea
npm run ci          # typecheck → vitest（182 用例）→ build → verify
```

- 单测与集成分层、必配用例见 `docs/testing.md`。
- 临时实例：
  ```powershell
  dsh --profile rea-e2e --port 3081 --no-open
  # token 在终端日志；Playwright(channel=msedge) 打开 URL，点左栏「REA 工作台」
  ```
- 桌面实例 API 必须带 `Origin: http://127.0.0.1:53939`（端口以实际为准）。
- 改 Host 后重载桌面实例：备份 `cordis.patch.yml` → 临时禁用 → 确认 404 → 恢复 → 等 8s →
  确认 `/status` 返回 `contractVersion=4`。

---

## 8. 安全红线

- 桌面 profile 是受保护区：改 `cordis.patch.yml` / `package.json` 前备份。
- 不改用户其它插件的源码或配置；只读参考。
- 不写全局环境变量；Node 只用配置的绝对路径；API 只绑 loopback。
- 信任栅栏、目标路径校验、selector 白名单、子进程最小环境、kill 树不得弱化。
- 提交前必须 `npm run ci` 绿；不提交 `.e2e/`。

---

## 9. 已知坑

- HMR 重挂用固定 locale 命名空间会 duplicate → apply 中断、入口消失；必须唯一命名空间。
- 插件路由必须自带信任栅栏；DSH 只保护 `/api`。
- 413 不能先 destroy 再回包，否则客户端收 ECONNRESET。
- MCP 挂载按 generation 串行，避免重复挂载/旧句柄丢失。
- MCP 握手超时后关闭 stdin，异步补发帧可能触发 `ERR_STREAM_WRITE_AFTER_END`；`send` 必须做
  可写性判断，fixture 也要监听 stdout error。
- `git grep` 只搜索已跟踪/已暂存内容；临时仓库测试要先 `git add`。

---

## 10. 接手第一步

1. `git status` 干净，`npm run ci` 绿。
2. 确认桌面插件启用；刷新页面验证左栏入口。
3. 停用 3s → 入口消失；启用 3s → 出现。
4. 打开工作台，逐项点页签、工作区抽屉、右键管理、对话/Git 搜索。
5. 用仓库内 `esbuild.exe` 跑一次「概览」，确认状态到 `succeeded`。
6. 改契约前先同步 `docs/CONTRACT.md` 与 `src/shared/contract.ts`，再跑 CI。
