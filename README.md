<div align="center">

**简体中文** · [English](README.en.md)

# dsh-rea

###  REA 逆向工程能力 梳理成DeepSeek Harness 插件

从二进制、安装包到运行时行为，在工作台里选目标、点运行、看证据。从而逆向；并且工作台的流程比mcp与直接命名更可控有效并且还能依据情况对插件进行调整

[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-4493F8?style=flat-square)](https://github.com/deepseek-ai)
[![REA](https://img.shields.io/badge/REA-v7-000000?style=flat-square)](https://rea.tools/)
[![Node](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/Windows%20primary%20%7C%20macOS%20%7C%20Linux%20partial-lightgrey?style=flat-square)](#)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square)](LICENSE)

[快速开始](#快速开始) · [功能](#功能) · [拖拽文件](#拖拽文件) · [架构](#架构) · [配置](#配置) · [FAQ](#faq) · [文档](docs/CLI.md)

<code>npm run ci</code>

</div>

> [!IMPORTANT]
> 本仓库是 **DeepSeek Harness（DSH）的第三方插件**，
> 逆向分析能力来自 [REA](https://rea.tools/)（`rea-agents` npm 包）；本插件负责页面、任务编排、状态诊断与对话工作台。



分析全部在本机执行。每条结论都尽量带证据与边界说明，不把“推断”包装成“已证实”。

## 功能

### 工作台

- **整页工作台**：左栏「REA 工作台」打开，而不是弹窗或侧边抽屉。
- **对话页**：流式对话；符合大家使用习惯
- **轨迹页**：按角色着色的时间轴，工具调用、助手回复、上下文注入分列，不混在聊天气泡里。

- **契约自愈**：页面每 5 秒以 `cache: 'no-store'` 轮询 `/rea/api/status`；Host 重载后顶部契约告警自动消失。

### 对话体验

工作和问答皆可是最小循环的agent



细节与边界：

- **类型**：不限制扩展名。DSH Harness 原生拖拽只接受 `image/png`、`image/jpeg`、`image/webp`、`image/gif`；本插件接受任意类型，是它的超集。`.exe` 已验证字节一致（12.3 MiB 的 `micro.exe` 导入前后 SHA-256 相同）。
- **大小**：单文件 ≤ **64 MiB**；导入接口请求体 ≤ 96 MiB（base64 编码后约 86 MiB）。
- **运行中拒收**：`busy`、`sending`、`stopping` 时不接收拖拽，避免把文件塞进正在跑的回合。
- **清理**：`imports/` 下的副本不会自动删除；不需要时手动清理即可。

## 快速开始

前置条件：

- 已安装并可运行的 **DeepSeek Harness**（桌面端，或 `web` profile）；
- **Node.js ≥ 22**（REA 子进程使用，也可在插件配置里指向独立 Node）；
- 一份可用的 **REA CLI**（`rea-agents`）与至少一个逆向引擎（Ghidra、IDA、Hopper、Kuna 之一）；
- 可选：JDK 25（Ghidra 需要）。

### 1. 安装插件

装进 DSH 的 profile，装完重启 DSH（或刷新页面）。两种方式任选其一。

**npm（预构建，推荐）**

```bash
dsh plugin --profile desktop add dsh-rea-studio
```

Web profile 把 `desktop` 换成 `web`；也可以直接在 DSH 里「插件 → 添加插件」，输入包名 `dsh-rea-studio`。

**GitHub（源码）**

```bash
dsh plugin --profile desktop add github:xzgjj/dsh-rea
```

也可以在「添加插件」里填 `https://github.com/xzgjj/dsh-rea`。源码安装会在本地执行构建脚本，pnpm 默认拦截；首次失败时按报错把 `dsh-rea-studio` 加入该 profile 的 `pnpm-workspace.yaml` → `allowBuilds`，再执行一次。要锁定某次提交可写 `github:xzgjj/dsh-rea#<commit>`。

> npm 上的 `dsh-rea` 是另一个只做 MCP 接入的适配包，不是本工作台；本插件的 npm 包名是 **`dsh-rea-studio`**。

### 2. 准备 REA

```bash
npm install --global rea-agents
rea --help
```

也可以不装全局，直接在插件配置里把 `reaScript` 指向 `npx` 缓存中的 `rea.mjs`。真实路径因安装方式而异，以本机为准。

### 3. 配置插件

安装后打开 DSH → 插件 → dsh-rea → 配置，按下面《配置》一节填入你机器上的真实路径；仓库里的默认值是作者本机布局，其他人直接装会指向不存在的路径。

### 4. 检查环境

打开左栏「REA 工作台」→ 顶部状态显示 `MCP 已连接` 即表示 Host 半与 REA MCP 正常。若显示契约告警，等待最多 5 秒让页面自愈；仍不消失时在插件页关闭再开启一次插件。

开发者在仓库目录里还可以跑：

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
src/host/analysis.ts 分析编排：目标/参数/运行时校验，HTTP 与 CLI 共用
src/host/rea-adapter.ts   REA CLI 适配边界（版本范围、命令映射）
src/client    左栏入口 + 整页工作台（对话 / 轨迹 / 统计）
src/cli       运维 CLI（doctor / verify / plan / analyze / catalog）
docs          CLI 与测试规范
```

Host 半通过 `/rea/api/*` 暴露状态、历史、任务、目录选择、子代理与文件导入；Client 半只依赖 DTO 与 SSE，不直接碰引擎进程。契约版本当前为 **8**，v8.1 只做向后兼容的可选增补。

CLI 用法见 [docs/CLI.md](docs/CLI.md)，测试规范见 [docs/testing.md](docs/testing.md)。

## 配置

安装后打开 DSH → 插件 → dsh-rea → 配置。下面这些路径要换成你机器上的真实值；仓库里的默认值是作者本机布局，不是通用默认。

| 键 | 填什么 |
| --- | --- |
| `engineRoot` | 引擎与独立 Node 的根目录，例如 `D:/rea-engines` |
| `nodeExecutable` | Node ≥ 22 可执行文件，例如 `<engineRoot>/node-v22.23.5-win-x64/node.exe` |
| `reaScript` | `rea-agents` 包里的 `scripts/rea.mjs`；全局安装可用 `npm root -g` 定位，npx 缓存在 `~/.npm/_npx` 下 |
| `ghidraHome` | Ghidra 安装目录，例如 `<engineRoot>/ghidra_12.2_PUBLIC` |
| `javaHome` | JDK 25 目录（Ghidra 用），例如 `<engineRoot>/jdk-25` |
| `mcpServerName` | 默认 `rea`，一般不用改 |
| `jobTimeoutMs` | 单任务超时，默认 `330000` 毫秒 |
| `maxJobs` | 并行任务上限，默认 `2` |
| `maxOutputChars` | 单次输出截断上限，默认 `200000` |
| `dataDir` | 历史、日志与 `imports/`，默认 `~/.dsh/dsh-rea`（尊重 `DSH_HOME`） |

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

**npm 上的 `dsh-rea` 是这个插件吗？**
不是。那个包只做 REA MCP 接入；本工作台的 npm 包名是 `dsh-rea-studio`，安装命令见「快速开始」。

**这个插件会替我安装 REA 或引擎吗？**
不会。REA、Ghidra、JDK 由你自行安装；插件只做探测、编排与展示。

**支持哪些平台？**
Host 半是 Node，理论上跨平台；当前默认配置与实机验收以 Windows 为主。macOS/Linux 需自行调整引擎路径与可执行文件名。



## 致谢与许可

- 逆向分析能力、MCP 工具与 CLI 归 [REA](https://github.com/morluto/rea) 所有，按其 MIT 许可使用。
- 本插件以 **Apache License 2.0** 发布，全文见 [LICENSE](LICENSE)。
- DeepSeek Harness 及其客户端 UI 归各自作者所有。

## 免责声明

仅对你拥有或获授权分析的软件使用本工具。不要用它绕过授权、破解商业软件或规避法律保护。分析结果可能不完整，结论应以证据为准。
