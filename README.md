<div align="center">

**简体中文** · [English](README.en.md)

# dsh-rea

### 把 REA 逆向工程能力接进 DeepSeek Harness 的整页工作台

看中一个功能，想知道它怎么实现？从二进制、安装包到运行时行为，在工作台里选目标、点运行、看证据。

[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-4493F8?style=flat-square)](https://github.com/deepseek-ai)
[![REA](https://img.shields.io/badge/REA-v7-000000?style=flat-square)](https://rea.tools/)
[![Node](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](#)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square)](LICENSE)

[快速开始](#快速开始) · [功能](#功能) · [拖拽文件](#拖拽文件) · [架构](#架构) · [配置](#配置) · [FAQ](#faq) · [文档](#文档)

<code>npm run ci</code>

</div>

> [!IMPORTANT]
> 本仓库是 **DeepSeek Harness（DSH）的第三方插件**，不是 REA 官方产品。
> 逆向分析能力来自 [REA](https://rea.tools/)（`rea-agents` npm 包）；本插件负责页面、任务编排、状态诊断与对话工作台。

DSH 里原本只有一个通用对话入口。面对逆向工程这类“长任务 + 多工具 + 多证据”的场景，纯聊天既看不到引擎状态，也不方便反复指定目标、选择和操作。`dsh-rea` 把 REA 的 MCP 工具和 CLI 封进一个三页签工作台：**对话、轨迹、统计**，并在右侧常驻分析设置。

分析全部在本机执行。每条结论都尽量带证据与边界说明，不把“推断”包装成“已证实”。

## 功能

### v8.1 工作台

- **整页工作台**：左栏「REA 工作台」打开，而不是弹窗或侧边抽屉。
- **对话页**：左侧对话流 + 右侧约 22% 分析设置（目标路径、操作、引擎），底部固定「运行」；运行摘要在输入框下方，显示轮次、步数、tok/s、token、缓存与上下文。
- **轨迹页**：按角色着色的时间轴，工具调用、助手回复、上下文注入分列，不混在聊天气泡里。
- **统计页**：右侧 27% 子代理栏，展示子智能体状态、token 与耗时；无数据只显示「暂无子代理。」，轮询失败保留上一次快照。
- **运行过程折叠**：工具回合开始时自动展开「正在执行 · N 条过程」，结束后折叠为「已完成，用时 X 秒 · N 条过程 · 上下文 · 工具」。整页重载后仍保持折叠。
- **契约自愈**：页面每 5 秒以 `cache: 'no-store'` 轮询 `/rea/api/status`；Host 重载后顶部契约告警自动消失。

### v8.1 对话体验

- **回答按 Markdown 渲染**：段落、二至四级标题、有序/无序列表、引用、围栏代码、加粗、行内代码与链接。不再把 `**加粗**` 和 `## 标题` 压成纯文本。
- **系统提示要求结构化输出**：先给结论，再分短段落；关键数字加粗，并列项用列表；仍禁止输出 Markdown 表格。
- **整页拖拽文件**：任意文件类型（含 `.exe`）拖到工作台即可加入对话，不限于图片。

## 拖拽文件

把文件从资源管理器拖到工作台任意位置，会出现「松开即可加入对话」浮层。松开后：

1. 页面读取文件字节，调用 `POST /rea/api/files/import`；
2. Host 把副本写入 `<dataDir>/imports/drea-<timestamp>-<name>`；
3. Host 返回绝对路径，composer 自动插入 `@<path>`（含空格时写成 `@"<path>"`）；
4. Agent 在后续回合可直接把该路径交给 REA 工具，或用自身工具读取。

细节与边界：

- **类型**：不限制扩展名。DSH Harness 原生拖拽只接受 `image/png`、`image/jpeg`、`image/webp`、`image/gif`；本插件接受任意类型，是它的超集。`.exe` 已验证字节一致（12.3 MiB 的 `micro.exe` 导入前后 SHA-256 相同）。
- **大小**：单文件 ≤ **64 MiB**；导入接口请求体 ≤ 96 MiB（base64 编码后约 86 MiB）。
- **为什么落盘**：DSH 渲染进程没有暴露 Electron `File.path`、`window.webUtils` 或 `window.require`，页面拿不到原生拖入文件的绝对路径。字节回传本机 Host 再落盘，是唯一不依赖外部上传、又能让 Agent 拿到真实路径的做法。
- **不是上传**：文件只写到本机 `imports/`，不出网。
- **运行中拒收**：`busy`、`sending`、`stopping` 时不接收拖拽，避免把文件塞进正在跑的回合。
- **清理**：`imports/` 下的副本不会自动删除；不需要时手动清理即可。

## 快速开始

前置条件：

- 已安装并可运行的 **DeepSeek Harness** 桌面端；
- **Node.js ≥ 22**；
- 一份可用的 **REA CLI**（`rea-agents`）与至少一个逆向引擎（Ghidra、IDA、Hopper、Kuna 之一）；
- 可选：JDK 25（Ghidra 需要）、对应平台的引擎路径。

### 1. 准备 REA

```bash
npm install --global rea-agents
rea --help
```

也可以不装全局，直接在插件配置里把 `reaScript` 指向 `npx` 缓存中的 `rea.mjs`。真实路径因安装方式而异，以本机为准。

### 2. 安装插件

DSH → 插件页 → 添加插件 → 选择本仓库目录 `D:\dsh\plugins\dsh-rea`。安装后刷新页面；客户端模块在页面加载时注册。

### 3. 检查环境

打开左栏「REA 工作台」→ 顶部状态显示 `MCP 已连接` 即表示 Host 半与 REA MCP 正常。若显示契约告警，等待最多 5 秒让页面自愈；仍不消失时在插件页关闭再开启一次插件。

也可以在终端验证：

```bash
npm run verify
```

## 使用

### 工作台对话

1. 在「分析设置」里填目标路径，或点「选择」浏览目录；
2. 选择操作（概览、二进制分析、Qt 工程等）与引擎（自动判断 / Ghidra / IDA / Hopper / Kuna）；
3. 点「运行」，或直接在输入框提问并回车；
4. 工具回合进行中，助手行顶部会显示可展开的过程摘要；结束后自动折叠；
5. 需要细节时点开「已完成」，查看上下文、推理与工具调用。

### 从 MCP 使用

插件把 REA 注册为 stdio MCP server（`serverName = rea`），工具以 `mcp__rea__*` 暴露给 Agent。适合让 Agent 自主选择工具，而不是走固定表单。

### 从 CLI 使用

仓库自带运维 CLI：

```bash
node lib/cli.js doctor     # 环境诊断
node lib/cli.js verify     # 契约与构建校验
node lib/cli.js plan       # 查看解析计划
node lib/cli.js analyze    # 运行一次分析
node lib/cli.js catalog    # 列出可用工具/命令
```

完整参数见 [docs/CLI.md](docs/CLI.md)。

## 架构

```
src/shared    纯函数与契约：契约版本、DTO、命令、目标解析、活动投影
src/host      Host 半：配置、运行时探测、任务、历史、MCP 挂载、/rea/api 路由
src/host/rea-adapter.ts   REA CLI 适配边界（版本范围、命令映射）
src/client    左栏入口 + 整页工作台（对话 / 轨迹 / 统计）
src/cli       运维 CLI（doctor / verify / plan / analyze / catalog）
docs          契约、架构、CLI、版本适配、回滚、设计与验收
```

Host 半通过 `/rea/api/*` 暴露状态、历史、任务、目录选择、子代理与文件导入；Client 半只依赖 DTO 与 SSE，不直接碰引擎进程。契约版本当前为 **8**，v8.1 只做向后兼容的可选增补。

接口细节见 [docs/CONTRACT.md](docs/CONTRACT.md)，设计取舍见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 与 [docs/SPEC-v8.1.md](docs/SPEC-v8.1.md)。

## 配置

默认值面向 Windows 本地环境；在插件配置中按需覆盖：

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `engineRoot` | `D:/rea-engines` | 引擎与独立 Node 的根目录 |
| `nodeExecutable` | `<engineRoot>/node-v22.23.5-win-x64/node.exe` | 插件使用的 Node |
| `reaScript` | `.../rea-agents/scripts/rea.mjs` | REA CLI 入口 |
| `ghidraHome` | `<engineRoot>/ghidra_12.2_PUBLIC` | Ghidra 安装目录 |
| `javaHome` | `<engineRoot>/jdk-25` | Ghidra 使用的 JDK |
| `mcpServerName` | `rea` | MCP server 名 |
| `jobTimeoutMs` | `330000` | 单任务超时 |
| `maxJobs` | `2` | 并行任务上限 |
| `maxOutputChars` | `200000` | 单次输出截断上限 |
| `dataDir` | `~/.dsh/dsh-rea`（尊重 `DSH_HOME`） | 历史、日志与 `imports/` |

引擎与 Node 只进入 REA 子进程，不修改全局 `PATH`、`JAVA_HOME`。

## 开发

```bash
npm install
npm run ci:fast    # typecheck + 279 用例
npm run ci         # ci:fast + build + verify（提交前必跑）
```

测试覆盖拖拽导入（含 `.exe` 字节一致性、路径清洗、空/非法 base64、超限）、Markdown 解析（段落、标题、列表、加粗、行内代码、链接、下划线标识不误判）以及既有路由、历史、MCP 与 UI 投影。

构建产物写入 `lib/`；交付前不保留其他构建目录。

## FAQ

**拖 `.exe` 会失败吗？**
不会。前端不按扩展名过滤，Host 也不校验类型；已验证 `.exe` 字节一致。只有大小与空文件会被拒绝。

**为什么文件被复制到 `imports/`？**
因为 DSH 页面拿不到原生拖拽文件的绝对路径。复制到本机目录后，Agent 才有稳定路径可用。

**旧回答还是没分段？**
Markdown 渲染只影响之后的新回答；已经以纯文本持久化的历史回合不会重新排版。重新提问即可看到新格式。

**MCP 显示未连接怎么办？**
先看「引擎与运行时」页的 Node、Ghidra、JDK 诊断；再确认 `reaScript` 路径可执行。`npm run verify` 会检查契约与构建。

**这个插件会替我安装 REA 或引擎吗？**
不会。REA、Ghidra、JDK 由你自行安装；插件只做探测、编排与展示。

**支持哪些平台？**
Host 半是 Node，理论上跨平台；当前默认配置与实机验收以 Windows 为主。macOS/Linux 需自行调整引擎路径与可执行文件名。

## 文档

- [接口契约](docs/CONTRACT.md)
- [工作台设计](docs/WORKBENCH-DESIGN.md)
- [对话交互](docs/WORKBENCH-CHAT-UX.md)
- [Agent 设计](docs/AGENT-DESIGN.md)
- [架构与工程规范](docs/ARCHITECTURE.md)
- [版本管理与 REA 适配](docs/COMPAT.md)
- [CLI](docs/CLI.md)
- [快照与恢复](docs/SNAPSHOT.md)
- [回滚](docs/ROLLBACK.md)
- [测试](docs/testing.md)
- [v8.1 规格](docs/SPEC-v8.1.md)
- [交接文档](docs/HANDOFF.md)

## 致谢与许可

- 逆向分析能力、MCP 工具与 CLI 归 [REA](https://github.com/morluto/rea) 所有，按其 MIT 许可使用。
- 本插件以 **Apache License 2.0** 发布，全文见 [LICENSE](LICENSE)。
- DeepSeek Harness 及其客户端 UI 归各自作者所有。

## 免责声明

仅对你拥有或获授权分析的软件使用本工具。不要用它绕过授权、破解商业软件或规避法律保护。分析结果可能不完整，结论应以证据为准。
