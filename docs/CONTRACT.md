# dsh-rea 接口契约（v0.1，待用户确认）

本文件是插件对外接口的唯一契约来源。实现、CLI、文档与测试必须与本文件一致；
变更契约先改本文件并说明原因。

## 1. 入口与界面

- 入口：DSH 左栏「**REA 工作台**」图标（`sidebar.panellist`，`id=rea-workbench`，`order=6`），点击打开同名整页工作台
  （`main`，`key=rea-workbench`）。机制与 `dsh-media-desk` 等插件一致：sidebar 行选中 main 面板。
- 不新增右上角按钮。
- 页面是整页工作台；插件启用时注册，停用时注销。
- 契约版本常量 `CONTRACT_VERSION`（当前 1）随 `/rea/api/status.contractVersion` 暴露，UI 只依赖本文档的 DTO。

## 2. 页面功能区（v2）

| 区域 | 内容 | 数据来源 |
|---|---|---|
| A 状态总览 | MCP 连接、工具数、REA 版本、Node 运行时、Ghidra/JDK 就绪 | `GET /rea/api/status` |
| B 引擎与运行时 | 各路径、版本、就绪状态、复检按钮 | `GET /rea/api/status` + `doctor` 任务 |
| C 分析面板 | 目标路径、操作、选择器、运行/取消、结果区（伪代码/档案/列表） | `POST/GET/DELETE /rea/api/jobs` |
| D 工具目录 | 按 family 分组的 MCP 工具表与可用性 | `GET /rea/api/catalog` |
| E 提示词启动器 | 按目标类型生成调查提示词，一键复制 | 本地模板（无网络） |
| F 诊断 | doctor 摘要、最近错误、任务历史（内存） | 任务结果 |

## 3. Host API（前缀 `/rea/api`）

统一响应：成功 `{ "ok": true, "data": ... }`；失败 HTTP 4xx/5xx + `{ "ok": false, "error": { code, message, details? } }`。

| 方法 | 路径 | 说明 | 成功 data |
|---|---|---|---|
| GET | `/rea/api/status` | 只读状态快照 | `StatusSnapshot` |
| POST | `/rea/api/restart` | 重启 REA MCP 连接（`mcpManager.restart`） | `{ restarted: true }` |
| GET | `/rea/api/catalog` | 工具目录（随包静态 catalog + 运行时可用性） | `CatalogView` |
| POST | `/rea/api/jobs` | 创建分析任务 | `JobView` |
| GET | `/rea/api/jobs/:id` | 查询任务 | `JobView` |
| DELETE | `/rea/api/jobs/:id` | 取消运行中的任务 | `JobView` |

任务种类：`doctor | analyze | function | decompile | search | instructions`。
请求体：`{ kind, target?, selector?, provider? }`；`doctor` 不需要 target，其余需要。

## 4. 任务契约

- 状态机：`running → succeeded | failed | canceled`（不可逆；完成后保留在内存，最多 20 条）。
- 时长：`jobTimeoutMs`（默认 330000ms，覆盖 Ghidra 冷启动），超时以 `TIMEOUT` 结束并杀掉子进程树。
- 并发：`maxJobs`（默认 2），超出返回 `JOB_LIMIT`。
- 结果：`{ provider?, text, truncated, meta? }`；`text` 超过 `maxOutputChars`（默认 200000）截断并置 `truncated=true`。
- 取消：DELETE 发送终止信号，状态置 `canceled`。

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

## 6. 环境变量（只注入插件挂载的 MCP client，绝不写全局）

插件在 Host 半内部挂载 REA MCP client（`src/host/mcp-mount.ts`），下面三个变量只进入该子进程：

| 变量 | 值 | 作用 |
|---|---|---|
| `GHIDRA_INSTALL_DIR` | `D:\rea-engines\ghidra_12.2_PUBLIC` | Ghidra provider |
| `JAVA_HOME` | `D:\rea-engines\jdk-25` | Ghidra 启动用 JDK 25 |
| `REA_MCP_TOOL_CATALOG_PROFILE` | `hot-cold` | 只先广告 5 个工具，省上下文 |

可选：`REA_MCP_TOOL_FAMILIES`、`REA_ANALYSIS_PROVIDER`（通过挂载 config 扩展）。

隔离原则：Node 只通过配置里的绝对路径使用；不改 PATH / 系统或用户环境变量，不 `nvm use`。

## 7. CLI（`dsh-rea`，bin/dsh-rea.mjs）

| 命令 | 说明 |
|---|---|
| `dsh-rea doctor [--json]` | 检查 Node/REA/Ghidra/JDK 路径与版本，退出码 0/1 |
| `dsh-rea verify [--json]` | 校验 bundle 完整性（manifest、exports、patch、locale、icon） |
| `dsh-rea plan [--json]` | 打印 `dsh-rea` 行的 YAML 片段（MCP 客户端由插件自行挂载） |
| `dsh-rea analyze <target> --kind <k> [--selector s] [--provider p] [--json]` | 直接调用隔离 Node + REA CLI，输出归一化结果 |
| `dsh-rea catalog [--json]` | 打印工具目录 |

入口模式：`node bin/dsh-rea.mjs <cmd>`；`npm exec dsh-rea -- <cmd>`；安装后可 `dsh-rea <cmd>`。
配置优先级：命令行参数 > `DSH_REA_*` 环境变量 > 默认值。
完整参数、示例见 `docs/CLI.md`。

## 8. 插件管理方式

- 安装：DSH 插件页 → 添加插件（本地目录 `D:\dsh\plugins\dsh-rea`），或 `plugin_manager install_bundle`。
- 开关：插件页开关（bundle 启用/停用）；左栏入口与整页随启用/停用注册/注销。
- 卸载：插件页卸载；Host 行与它内部挂载的 MCP 客户端一起移除。
- 升级：覆盖源码目录 → `npm run ci` → 重启 DSH（Host 半重载）；客户端半需要刷新页面。
- 回滚：`git checkout <tag>` + `npm install` + `npm run build`；详见 `docs/ROLLBACK.md`。
- 工具命名：MCP 工具以 `mcp__rea__<tool>` 注册；hot-cold 目录初始只有 5 个工具 + `discover_tools`。
- 版本适配：见 `docs/COMPAT.md`；REA CLI 差异只允许改 `src/host/rea-adapter.ts`。

## 9. 权限与安全

- 路由同源，沿用宿主的页面认证；不新增对外端口。
- 目标文件只读，不写入目标目录；输出只进内存与页面。
- 只执行配置里固定的 `nodeExecutable` / `reaScript`，参数以数组传递，不经 shell；不接受用户提供的任意命令。
- 引擎路径、目标路径做规范化与存在性校验；拒绝 NUL、空串、非绝对路径。

## 10. 错误模型

- 内部一律抛异常：`ReaError extends Error { code, message, details? }`。
- 路由边界统一捕获 → `{ ok:false, error }` + HTTP 映射；单任务内部错误进入任务 `error`。
- 错误码：`INVALID_REQUEST` `INVALID_TARGET` `TARGET_NOT_FOUND` `TARGET_NOT_FILE`
  `REA_NOT_INSTALLED` `NODE_INCOMPATIBLE` `ENGINE_MISSING` `JOB_NOT_FOUND`
  `JOB_LIMIT` `NOT_FOUND` `TIMEOUT` `CANCELED` `SPAWN_FAILED` `PROVIDER_ERROR` `INTERNAL`。

## 11. 待用户确认

1. 标签页名「REA 工作台」是否合适？
2. 分析操作集合 `analyze / function / decompile / search / instructions` 是否够用？是否需要加 `strings` / `xrefs`？
3. CLI 命令集合是否按第 7 节？
4. 默认值：超时 330s、并发 2、输出上限 20 万字符，是否接受？
5. 页面板块 A–F 是否齐全/删减？
