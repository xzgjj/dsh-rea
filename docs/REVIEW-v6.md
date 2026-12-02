# dsh-rea v6 Review 记录（2026-12-02）

范围：原生目录选择、工作区抽屉改版（置顶新对话 / 分组加号 / 只搜对话）、盘符纵向菜单、
右栏对话记录、`D:\ai\_my_project\dsh-min-agent` 最小 Agent，以及契约/文档同步。

三轮 review 均由同一实现 agent 按不同检查面执行：① Host 与错误路径；② Client 交互与可访问性；
③ 测试、文档与契约一致性。每轮发现的问题当场修复并回归。

## Review 1 — Host 与错误路径

检查项：目录选择 seam 优先级、取消语义、异常回退、HTTP 错误映射、原生弹窗实测。

发现并修复：

1. `directoryPicker.capability()` 自身抛异常时，原实现会让整个请求失败，不再走 Electron/
   PowerShell 回退。修复为单层 `try`，把它当作“seam 不可用”继续回退；新增单测
   `falls back to Electron when the native capability itself throws`。
2. 原生 `pick(signal)` 抛普通 Error 时继续回退；抛 `ReaError`（含超时）时不回退，避免用户在
   原生对话框里等待时又弹出第二个对话框。
3. 真实 Host 实测：3081 实例 `POST /rea/api/folder/pick` 弹出系统 `Select Workspace Directory`
   对话框；Esc 取消后进程退出。证明 `ctx.directoryPicker` native 分支可用，不再复现
   `the operating-system folder dialog is only available in the desktop Host`。

结论：通过。桌面实例已重启到 `contractVersion=6`，并在桌面 Host 的 `POST /rea/api/folder/pick`
实测弹出 `Select Workspace Directory`，取消后正常返回。

## Review 2 — Client 交互与可访问性

检查项：新对话位置与分隔、每工作区加号语义、搜索移除 Git、盘符菜单尺寸、记录区选择与详情。

发现并修复：

1. 记录详情原有一个「×」关闭按钮，但 `recordId` 为空时 `useEffect` 会立刻自动选回最后一条，
   按钮实际无效。修复为移除该按钮，记录详情保持“始终选中一条”，避免欺骗性控件。
2. 消息记录详情头部重复显示摘要，正文 `<pre>` 又显示一次全文，视觉上同一段出现两遍。修复为
   头部只显示角色（你/助手/工具名），正文只显示一次；截图复核通过。
3. `conversationRecords` 对空消息硬编码中文「（空）」，破坏 locale 一致性。修复为空摘要，
   详情仍回退到 `record.empty`。
4. 新会话工作区解析内联在组件里，难测且分支多。抽成纯函数 `newConversationWorkspace`，
   覆盖“显式分组 / 未分组 / 当前工作区 / 目标目录”四种路径，新增 2 个单测。
5. headless Edge 实测分组「＋」：点击 `dsh-rea` 分组加号后，当前会话 workspace 变为
   `D:\dsh\plugins\dsh-rea`，会话数 +1；测试会话已删除，未污染状态。
6. 盘符菜单实测三个条目为纵向排列，`C:`/`D:`/桌面每项 `180×32.75px`，均为完整横条。

结论：通过。备注：右侧记录目前是既有 296px rail 内的记录区，不是 DSH 原生可拖拽的独立
details 栏；若 owner 要完全复刻原生拖拽胶囊，需要另开一版交互设计。

## Review 3 — 测试、文档与契约一致性

检查项：契约版本、Git 残留、测试基线、CLI 文档、最小 Agent 可维护性。

发现并修复：

1. 全仓检索 `git/search`、`Git 搜索`、`搜索对话或 Git`、`CONTRACT_VERSION = 5`、`33 文件 /
   213 用例`：CONTRACT、HANDOFF、WORKBENCH-DESIGN、testing 的旧口径已改；`src/client/locale.ts`
   旧 Git 词条已删；仅历史说明中保留“v6 已删除”的变更记录。
2. `docs/testing.md` 基线更新为 **34 文件 / 224 用例**，新增 folder-picker 8 例、
   components 14 例、HTTP carrier 6 例。
3. `docs/CONTRACT.md` 升到 v6：删除 `GET /rea/api/git/search`，目录选择改为
   `ctx.directoryPicker` native → Electron → PowerShell，新增对话记录与抽屉/菜单行为。
4. 最小 Agent `src/agent.ts` 原用 `undefined as unknown as AgentHandleLike` 占位；改为
   `handle: AgentHandleLike | null`，并把“打开中”状态提前登记为 busy，避免同一对话并发
   创建两个 session。`disposeSessions` 过滤空 handle。`npm test` 6/6、`npm run demo` 通过。
5. CLI 本轮未改命令面；`docs/CLI.md` 的入口模式、命令表、参数、配置、环境变量与示例均已存在，
   待 owner 按 §「接口核对」逐项确认后冻结。

结论：通过。

## 验证证据

| 项 | 结果 |
|---|---|
| `npm run ci` | typecheck + 34 文件 / 224 用例 + build + verify 全绿 |
| `node .e2e/cdp-v6-fresh.mjs` | 抽屉、分组加号、盘符纵向、右栏记录截图 |
| `node .e2e/cdp-v6-newchat.mjs` | 分组加号创建会话，workspace 正确 |
| `POST /rea/api/folder/pick` | 真实弹出 `Select Workspace Directory`，Esc 取消 |
| `dsh-min-agent/npm test` | 6/6 通过 |
| `dsh-min-agent/npm run demo` | 输出「最小 Agent 已连通。」 |

截图：`.e2e/v6-chat-ui.png`、`.e2e/v6-drawer-ui.png`、`.e2e/v6-picker-ui.png`。
