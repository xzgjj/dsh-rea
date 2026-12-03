# dsh-rea CLI

运维用命令行：检查隔离运行时就绪状态、校验 bundle、打印注册片段、直接跑一次 REA 分析，
或通过运行中的工作台驱动一轮 Agent（`loop`，只走 HTTP，不读写项目文件）。
CLI 不读写 DSH profile，不修改全局环境。

## 1. 入口模式

| 模式 | 命令 | 适用 |
|---|---|---|
| 直接执行 | `node bin/dsh-rea.mjs <cmd>` | 开发、无全局安装 |
| npm exec | `npm exec -- dsh-rea <cmd>`（在本包目录） | 本包内使用 |
| 全局链接 | `npm link` 后 `dsh-rea <cmd>` | 日常使用（可选） |
| 脚本化 | `node bin/dsh-rea.mjs <cmd> --json` | CI、自动化，输出单行 JSON |

`--json` 时 stdout 只有一个 JSON 对象；诊断与进度写 stderr。全局 `--help`、`--version`
在任何命令前都可使用，均退出 0。

## 2. 命令列表

| 命令 | 用途 | 关键参数 | 退出码 |
|---|---|---|---|
| `doctor` | 检查 Node / REA / Ghidra / JDK 就绪状态 | `--json` `--config` | 0 就绪 / 1 未就绪 |
| `verify` | 校验 bundle 清单、文件、locale、icon、构建产物与新鲜度，以及 `package.json` 版本与 `CHANGELOG` 顶部标题一致 | `--json` | 0 通过 / 1 失败 |
| `plan` | 打印 `dsh-rea` 行的 YAML 片段（MCP 客户端由插件自行挂载） | `--json` `--config` | 0 |
| `analyze` | 通过隔离 Node 调用 REA CLI 执行一次分析 | `<target>` `--kind` `--selector` `--provider` `--timeout` `--config` `--json` | 0 / 2 / 3 / 4 / 5 |
| `catalog` | 打印 MCP 工具列表 | `--timeout` `--config` `--json` | 0 / 5 |
| `loop` | 通过运行中的工作台驱动一轮 Agent（SSE/NDJSON） | `<prompt>` `--url` `--profile` `--conversation` `--timeout` `--json` | 0 / 2 / 3 / 6 |

全局选项：`--help` 打印用法并退出 0；`--version` 打印 `package.json` 同版本并退出 0。

## 3. 子命令语法与参数

### doctor

```text
dsh-rea doctor [--json] [--config <file>]
```

| 参数 | 必填 | 说明 |
|---|---|---|
| `--json` | 否 | 单行 JSON，含 `nodePath/nodeVersion/reaScript/ghidraPath/javaPath` 等 |
| `--config` | 否 | 覆盖默认配置（见 §4） |

检查项：Node 路径与版本（是否满足 REA 要求）、REA 入口脚本存在、Ghidra 目录与
`Ghidra/application.properties` 版本、JDK 可执行与版本。只读，不启动引擎。

### verify

```text
dsh-rea verify [--json]
```

| 参数 | 必填 | 说明 |
|---|---|---|
| `--json` | 否 | `{ "ok": true, "checks": [...] }` |

等价于 `npm run verify`：manifest、exports、`files` 条目、`cordis.patch.yml` 行、locale 中英键同构、
icon、`lib/` 构建产物，以及仓库内 `lib` 是否新于 `src`（安装包无 `src` 时跳过新鲜度项）。
包根从 CLI 模块位置推导，可在任意工作目录执行；退出码 1 表示任一项失败。

### plan

```text
dsh-rea plan [--json] [--config <file>]
```

| 参数 | 必填 | 说明 |
|---|---|---|
| `--json` | 否 | `{ "yaml": "..." }` |
| `--config` | 否 | 覆盖默认配置 |

输出一段可直接粘贴的 YAML：`dsh-rea` 行（插件 config）。MCP 客户端由 Host 半内部挂载，
不要额外添加 `mcp-client` 行。

### analyze

```text
dsh-rea analyze <target> [--kind analyze|function|decompile|search|instructions]
                          [--selector <name|0xADDR>] [--provider <id>]
                          [--timeout <ms>] [--config <file>] [--json]
```

| 参数 | 必填 | 说明 |
|---|---|---|
| `<target>` | 是 | 绝对盘符路径（UNC/设备路径拒绝）；存在性、NUL/空串校验；只接受一个位置参数 |
| `--kind` | 否 | 默认 `analyze`；`function`/`decompile`/`search`/`instructions` 需要 `--selector`；`doctor` 请用 `dsh-rea doctor` |
| `--selector` | 视 kind | 函数名、十六进制地址或搜索串；禁止以 `-` 开头，字符白名单 |
| `--provider` | 否 | `ghidra` 等；省略交给 REA 选择；显式 `ghidra` 但未配置时退出 3（`ENGINE_MISSING`） |
| `--timeout` | 否 | 毫秒，默认 330000 |
| `--config` | 否 | JSON 配置文件，覆盖默认路径 |
| `--json` | 否 | 布尔开关，不消费后一个参数；单行 JSON 输出 |

输出（JSON 成功）：`{ ok: true, provider, durationMs, truncated, text }`；
失败：`{ ok: false, error: { code, message, details? } }`，退出码 5。

### catalog

```text
dsh-rea catalog [--timeout <ms>] [--config <file>] [--json]
```

| 参数 | 必填 | 说明 |
|---|---|---|
| `--timeout` | 否 | MCP 握手超时，默认 60000 ms（与实现一致；任务分析超时为 330000 ms） |
| `--config` | 否 | 覆盖默认配置 |
| `--json` | 否 | 单行 JSON 工具列表 |

执行 `rea mcp` 握手并列出工具；失败退出码 5。

### loop

```text
dsh-rea loop <prompt> --url <http://127.0.0.1:port>
                  [--profile full|safe-chat|rea-readonly]
                  [--conversation <id>] [--timeout <ms>] [--json]
```

| 参数 | 必填 | 说明 |
|---|---|---|
| `<prompt>` | 是 | 用户消息（多个位置参数以空格拼接），截断到 8000 字符 |
| `--url` | 是 | 运行中的工作台地址，必须是 loopback（`127.0.0.1`/`localhost`/`::1`）+ http(s)；只用于拼 `/rea/api/chat/stream`，不接受远端主机 |
| `--profile` | 否 | 能力档，默认 `safe-chat`：只放行对话与只读联网工具；`rea-readonly` 额外放行 `mcp__rea__*`；`full` 为页面同款完整工具面 |
| `--conversation` | 否 | 复用已有会话 id；省略时工作台用当前活动会话 |
| `--timeout` | 否 | 整轮上限，默认 600000 ms；超时中止请求并退出 6 |
| `--json` | 否 | 每个 SSE 帧输出一行 NDJSON（`{"type":"delta"|"run"|"done"}`），stdout 不含人类文案 |

行为：POST `/rea/api/chat/stream`，解析 `delta`（助手文本）、`run`（`RunEvent`：思考/工具/回合/统计）、
`done`（完整 `ChatResponse`，仅 `--json`）与 `error`（终结错误）。文本模式把 `delta` 原样写到 stdout，
思考/工具/回合行写到同一 stdout 的紧凑标记（`[tool ...]`、`[turn N end reason]`），错误写 stderr。
本命令**只走 HTTP**：不读取项目文件、不加载 `DSH_REA_*` 配置、不写历史以外的任何状态；历史由工作台写入。
同一会话再次调用是“最新输入抢占”，旧回合收到 `CANCELED` 终结帧。

## 4. Profile / 配置加载机制

CLI **不读取** DSH profile，也不解析 profile patch；它只读本包 `package.json`（版本）并使用
与 Host 半相同的默认配置常量。

优先级（高 → 低）：命令行参数 → `DSH_REA_*` 环境变量 → `--config` 文件 → 内置默认值。

| 键 | 环境变量 | 默认 |
|---|---|---|
| `engineRoot` | `DSH_REA_ENGINE_ROOT` | `D:/rea-engines` |
| `nodeExecutable` | `DSH_REA_NODE` | `D:/rea-engines/node-v22.23.5-win-x64/node.exe` |
| `reaScript` | `DSH_REA_SCRIPT` | `D:/dsh/vendor/rea-agents/node_modules/rea-agents/scripts/rea.mjs` |
| `ghidraHome` | `DSH_REA_GHIDRA_HOME` | `D:/rea-engines/ghidra_12.2_PUBLIC` |
| `javaHome` | `DSH_REA_JAVA_HOME` | `D:/rea-engines/jdk-25` |
| `jobTimeoutMs` | `DSH_REA_TIMEOUT_MS` | `330000` |
| `maxOutputChars` | `DSH_REA_MAX_OUTPUT_CHARS` | `200000` |
| `mcpServerName` | — | `rea` |

## 5. 插件管理方式

| 操作 | 方式 |
|---|---|
| 安装 | DSH 插件页 → 添加插件 → 输入包名 `dsh-rea-studio` 或 GitHub 地址；或 `dsh plugin --profile desktop add dsh-rea-studio` |
| 启用/停用 | 插件页对应 bundle 的开关 |
| 卸载 | 插件页卸载（同时移除内部挂载的 MCP 客户端） |
| 升级 | 重新安装目标版本：`dsh plugin --profile desktop add dsh-rea-studio@<version>`；源码方式重装 GitHub 源 |
| 回滚 | 安装旧版本：`dsh plugin --profile desktop add dsh-rea-studio@<version>` |

## 6. 环境变量与权限

| 变量 / 通道 | 作用对象 | 是否落盘 | 说明 |
|---|---|---|---|
| `DSH_REA_ENGINE_ROOT` 等 `DSH_REA_*` | CLI 子进程 | 否 | 只影响本次进程，不写全局环境 |
| `GHIDRA_INSTALL_DIR` / `JAVA_HOME` | REA 子进程 | 否 | 由配置注入，不透传宿主凭据 |
| `REA_JADX_MCP_JAR` / `REA_APKTOOL_COMMAND` / `REA_ADB_PATH` / `REA_WABT_BIN_DIRECTORY` / `REA_IDA_MCP_CONFIG` / `REA_KUNA_COMMAND` | MCP 与 CLI 子进程 | 否（可写 `providers.json`） | provider 开关；只接受绝对路径，相对路径被丢弃 |
| `<dataDir>/providers.json` | Host → MCP/CLI 子进程 | 是 | 扁平字符串 map，键为上一行的变量名；Host 每次挂载、每次任务与每次 CLI 调用重新读取 |
| `<dataDir>/jobs.json` | Host | 是 | 「最近任务」持久化（`version: 1`，最多 20 条） |
| `DSH_HOME` | Host / CLI 数据目录 | 否 | 默认 `~/.dsh`，插件状态在 `<DSH_HOME>/dsh-rea` |
| `PATH/PATHEXT/SystemRoot/TEMP/TMP/USERPROFILE/APPDATA/LOCALAPPDATA/ComSpec` | REA 子进程 | 否 | 最小白名单，其余变量丢弃 |

- 仅 CLI 子进程使用 `DSH_REA_*`；不写全局。
- provider 解析顺序：宿主进程环境 > `<dataDir>/providers.json` > 行配置的 `ghidraHome` / `javaHome`。
  文件里未知的键、非字符串、相对路径都会被忽略，不会进入子进程环境。
- 生效时机：MCP 子进程在启动时拿到这份环境，改 `providers.json` 后点一次「重启连接」重挂子进程
  即可；`dsh-rea analyze` / `dsh-rea catalog` 每次调用重新读取，不需要重挂。已配置路径下补装二进制
  无需重启，REA 每次调用重新探测。
- 自检：`rea doctor --provider jadx --json`（或 `ida`）给出该 provider 的缺失项与 remediation；
  `GET /rea/api/catalog.capabilities.providers` 给出同样的配置/安装状态，供页面展示。
- `loop` 不读任何 `DSH_REA_*`：它只接受 `--url`/`--profile`/`--conversation`，并把能力档交给工作台执行。
- `loop` 只能连 loopback；工作台自身仍校验 `Origin`/`Host`，无 `Origin` 的脚本请求只允许 loopback `Host`。
- REA 子进程使用最小白名单环境 + 配置注入的 `GHIDRA_INSTALL_DIR`、`JAVA_HOME`。
- 只执行配置里固定的 `nodeExecutable` 与 `reaScript`；参数数组传递，不经 shell。
- `loop` 不读目标文件、不列目录、不改工作台状态；`safe-chat` 连 MCP 分析工具也不可达。
- 目标文件只读；不创建临时文件、不写目标目录。
- Host 的 HTTP 入口仅监听 loopback，另有跨站/Origin 栅栏。

## 7. 典型示例

可直接复制执行，覆盖安装、初始化、日常操作与脚本化调用。

```bash
# 安装/校验（在仓库目录内）
cd <仓库目录>
npm install
npm run ci

# 首次初始化：确认引擎与运行时
node bin/dsh-rea.mjs doctor
node bin/dsh-rea.mjs doctor --json

# provider 自检（REA 自带 CLI，不是本插件的 doctor）
node <REA>/scripts/rea.mjs doctor --provider jadx --json

# 打印注册片段（手工注册时）
node bin/dsh-rea.mjs plan

# 日常：概览一个开源样本（约 200s，Go/Ghidra 首次开销大）
node bin/dsh-rea.mjs analyze "<你的样本>/micro.exe" --kind analyze

# 日常：反编译一个函数
node bin/dsh-rea.mjs analyze "C:/Windows/System32/notepad.exe" --kind decompile --selector main --json

# 脚本化：只取伪代码文本（jq）
node bin/dsh-rea.mjs analyze D:/samples/app.exe --kind decompile --selector 0x1000 --json | jq -r .text

# 脚本化：失败即退出（CI/批处理）
node bin/dsh-rea.mjs analyze D:/samples/app.exe --kind analyze --json > out.json || exit 1

# 校验 bundle（CI 同款）
node bin/dsh-rea.mjs verify

# Agent 循环：对运行中的工作台提问（默认 safe-chat，先启动工作台）
node bin/dsh-rea.mjs loop "这个样本导出哪些字符串？" --url http://127.0.0.1:9123

# 复用会话 + 只读分析档，NDJSON 供脚本消费
node bin/dsh-rea.mjs loop "继续分析 main 的调用链" --url http://127.0.0.1:9123 \
  --conversation c-1 --profile rea-readonly --json | jq -c 'select(.type=="delta")'

# 脚本化：失败即退出（6 = 回合失败，3 = 工作台不可达）
node bin/dsh-rea.mjs loop "总结上一轮结果" --url http://127.0.0.1:9123 --json > loop.ndjson || exit $?
```

## 8. 退出码

| 码 | 含义 |
|---|---|
| 0 | 成功 |
| 1 | 检查未通过（doctor/verify） |
| 2 | 用法错误 |
| 3 | 运行时就绪检查失败（Node/REA/引擎） |
| 4 | 目标路径非法或不存在 |
| 5 | 分析失败（REA 返回错误或超时） |
| 6 | 回合失败（`loop` 收到 `error` 帧或超时） |

## 9. 冻结口径（stage-15，stage-17 修订 loop 一项）

本节是 CLI 对外契约的冻结基线；改动需同时改 `CONTRACT.md`、本文件与测试。

| 项目 | 冻结值 | 说明 |
|---|---|---|
| 入口 | `node bin/dsh-rea.mjs <cmd>` | `lib/cli.js` 只是构建产物，不作为文档入口 |
| 全局开关 | `--help` / `--version` | 布尔开关，退出 0，不消费后一个参数 |
| JSON 输出 | `--json` | 布尔开关；stdout 单行 JSON（`loop` 为每帧一行 NDJSON），诊断走 stderr |
| 退出码 | `0..6` | stage-17 新增 6 = `loop` 回合失败；`loop` 用法错误仍为 2，工作台不可达为 3 |
| `loop` 传输 | HTTP `POST /rea/api/chat/stream` | 只连 loopback；不读写项目文件；默认 `safe-chat` |
| `loop` 能力档 | `full` / `safe-chat` / `rea-readonly` | 与 `ChatRequest.profile` 同源；非法值退出 2 |
| `verify` 包根 | 由模块位置推导 | 不新增 `--root`；CI 在包根执行，安装包无 `src` 时跳过新鲜度 |
| `Content-Type` 缺省 | 放行 | 仅 loopback 受信入口；兼容本地脚本，不改为 400 |
| 配置优先级 | 参数 → `DSH_REA_*` → `--config` → 默认 | 见 §4，不读取 DSH profile；`loop` 不读 `DSH_REA_*` |
| folder-picker env | `DREA_PICK_START` 仅内部 | 不作为公开 CLI 环境变量；不扩大宿主 env 透传 |
| 版本 | `0.1.0` / contract v8 | `--version` 与 `package.json` 同源 |
