# 流式过程显示与轨迹记录的分工（stage-18）

## 0. 结论

对话页的「运行过程」是**摘要流**：一行一个动作，回答“正在想什么 / 跑了什么 / 结果如何”，
默认收起长内容；「轨迹」页与统计页的「对话记录」才是**完整记录**：保留思考全文、工具输入与输出。
两者共用同一份事件源（`session/event` → `RunEvent`），但投影不同，不能把记录字段直接倒进摘要行。

## 1. 上游（deepseek-harness）的做法

| 位置 | 机制 | 证据 |
|---|---|---|
| 思考（ReasoningRow） | 独立的 Think 行，**不是工具卡**：运行中摘要取最新非空行并横向跟随，结算后换成首行；展开才显示完整推理正文 | `ui-conversation/src/client/chat/ReasoningRow.tsx` |
| 思考与步骤 | reasoning 是 assistant 的块（`reasoning-delta` 带 `index`），按块序与 text / tool-call 交错；每个 step 一个 assistant 节点，只有“正在流式的最后一个块”算 running | `ui-conversation/src/client/conversation-nodes/assistant.ts:80-130`；`chat/AssistantMarkdown.tsx:53-70` |
| 工具行（ToolRow） | 单行：图标/状态点 + 标题 + `·` + 摘要；标题来自变体（Search/Bash/Read…），未知工具 `Tool call` + `name · args` | `ui-tool/src/client/tool/models/tool-call-model.ts` |
| 工具摘要 | 由**参数**推导：bash 先 `description` 后 `command`；search 取 `query/pattern/url`；read 取 `path/url`；文件工具摘要可点开路径 | 同上 `SUMMARY_KEYS`、`deriveSummary` |
| 展开内容 | IN = 美化后的参数 JSON，OUT = 结果正文；失败行摘要取错误首行；有 body/output/卡片才可展开 | `ToolRow.tsx:149-290`、`tool-call-model.ts:228-239` |
| 上下文注入 | 每条注入项一行，带 provenance，可展开看内容，不与思考/工具混排 | `ui-conversation/README.zh.md`（DisclosureRow 段） |
| 工具分发 | 按 wire 名称映射 search/read/shell/write/edit/code/generic，通用卡片兜底 | `ui-tool/README.zh.md` |
| 轨迹/详情 | 独立包 `ui-trajectory` 与 `conversation.details.tool` 才是完整载荷与 raw fallback | `ui-trajectory/README*`、`ui-conversation/README.zh.md` |

核心原则：**聊天行只承诺摘要，展开只承诺这一次调用的 IN/OUT；跨轮、可检索、带完整载荷的记录归轨迹。**
我们此前把 `tool/result` 的原文（如 `started terminal session pty-3 …`）直接写进摘要行，
又把 `tool/call` 的原始 JSON 参数当摘要，并把同一 step 的思考合并成一行，导致“对话里出现轨迹内容、
看不到思路链”。

## 2. 本项目的目标模型

### 2.1 数据（`ActivityItem`，可选字段增量，不提升契约版本）

| 字段 | 用途 | 谁读 |
|---|---|---|
| `label` | 已本地化的动作名（`运行命令`、`联网搜索`、`分析函数`…） | 对话行 |
| `text` | **摘要**：命令首行 / 查询词 / 文件路径；思考行仍是全文（≤2400） | 对话（思考只取尾行） |
| `name?` | wire 工具名，供图标/配色与旧数据兜底 | 对话、轨迹 |
| `detail?` | 输入载荷（原始参数，≤1200），只在展开的 IN 栏显示 | 展开 |
| `output?` | 输出载荷（原始结果，≤1200），只在展开的 OUT 栏显示 | 展开 |

### 2.2 投影规则（`src/shared/tool-presentation.ts`，纯函数，Host/页面共用）

- 工具名 → 动作名：`terminal/bash/shell/pwsh` → `运行命令`；`read` → `读取文件`；`write` → `写入文件`；
  `edit/multi_edit` → `修改文件`；`glob` → `查找文件`；`grep` → `搜索代码`；`rea_web_search` → `联网搜索`；
  `rea_web_fetch` → `抓取网页`；`ask_user_question` → `向你确认`；`todo_write` → `更新计划`；
  `mcp__rea__<tool>` → REA 短名（`分析函数`/`反编译`/`搜索字符串`/`导入表`/`导出表`/`交叉引用`/`节区`/`函数列表`…）；
  其余保留 wire 名。
- 参数 → 摘要：按 `description / command / query / question / path / file_path / pattern / url / target / selector`
  优先级取主参数（shell 的 `description` 是人写的意图，优先于命令正文）；只取首行；压平空白，截断 120 字符；
  解析失败时用原始串；对象无匹配键时展示 `key=value` 概要。
- 结果 → OUT：保留原文（去掉 ANSI），截断 1200；摘要行**不再替换**为结果原文；失败时摘要换成错误首行。
- 输入 → IN：JSON 参数美化（2 空格缩进）后截断 1200，和 Harness 的 IN 栏一致。
- 思考 → 摘要：运行中取**最后一个非空行**（实时跟随），结算后取**首行**（与 ReasoningRow 一致）；
  展开给全文（≤2400）。
- 思考分块：`thinking` 事件带 assistant 块 `index`，同一 step 的不同块是**不同行**，保持流式顺序
  （`思考 → 工具 → 思考`），不再把后来的推理合并回旧行。
- 上下文：每个注入项一行（`context-<id>`），保留 label 与 detail，不再压成一行。
- 旧数据（无 `name/detail/output`）：先用 `trace` 按 `callId` 找回动作名与载荷；找不到时
  `legacyTextSummary` 把结果 JSON 折叠成“已返回 N 条结果”、终端横幅折叠成“终端会话已启动”；
  绝不把旧 JSON 原样画在对话行。

### 2.3 渲染分工

| 面 | 显示 | 不显示 |
|---|---|---|
| 对话「运行过程」 | 每条上下文一行；思考行（运行中尾行 / 结算首行）；工具动作名 + 摘要 + 状态点；展开该行给 IN/OUT | 跨轮时间轴、完整思考、未展开的工具载荷 |
| 轨迹页 | 每轮的 系统/用户/上下文/**思考**/工具（动作名+摘要）/助手 | 单次调用的全高详情（留给展开） |
| 统计页「对话记录」 | 消息全文、工具输入/输出、失败标红 | 摘要式动作名（记录页保留 wire 名） |

## 3. 改动清单

1. 新增 `src/shared/tool-presentation.ts`（动作名、参数摘要、结果清洗、思考尾行）与其单测。
2. `src/shared/activity.ts`：工具行写摘要 + `name/detail/output`；结果只补 `output`，不改摘要；
   `activityFromTurn` 同步；思考保持全文。
3. `src/shared/contract.ts`：`ActivityItem` 三个可选字段（`name/detail/output`），契约 §11 补一行。
4. 对话行：`ActivityRow` 用 `item.label` + `item.text`，思考取尾行；展开显示 IN/OUT（`record.input/output` 标签），
   工具行不再把原始 JSON 当摘要。
5. 轨迹页：`TrajectoryRound` 增加 `activity`，渲染思考行；工具行用动作名 + 参数摘要（wire 名放 title）。
6. 旧历史：`upgradeActivity` 用 `trace` 按 `callId` 回填动作名/载荷；无 trace 时折叠为可读摘要。
7. 回归：截图场景写成用例——终端启动横幅不得成为摘要；`{"query":"网络通信 加密"}` 必须显示为
   `联网搜索 · 网络通信 加密`；失败调用摘要显示错误首行；同一步两个推理块保持两行且顺序不变。

## 4. 测试矩阵

- `tool-presentation.test.ts`：动作名映射（shell/read/grep/web/rea/未知）、参数优先级与 command 首行、
  JSON 解析失败、ANSI/pty 横幅清洗、结果截断、思考尾行。
- `activity.test.ts`：call 行摘要不含原始 JSON；result 行摘要不变、`output` 有值；失败行；旧数据重建；
  两个推理块分两行并保持流式顺序；旧行升级不出现结果 JSON。
- `trajectory.test.ts`：轮次携带 `activity`，思考行进入轨迹、助手预览不受影响。
- 对话行渲染（`components.ts`）依赖 `typecheck` 与截图场景（终端横幅、搜索 query）；目前没有 DOM 快照脚手架，
  不虚构快照用例。

## 5. 实施结果（2026-12-03，stage-18）

- `npm run ci` 全绿：51 文件 / 402 例，`verify: all checks passed`。
- 对话页：思考行与工具行按真实流序交错——`思考 → 运行命令 · Probe pandas → 思考 → 联网搜索 · 成都天气`；
  终端启动横幅与搜索结果 JSON 只出现在展开后的 OUT，不再顶替摘要。
- 思考行运行中显示最新一行、结算后显示首行；展开显示完整推理，与上游 `ReasoningRow` 一致。
- 轨迹页：新增「思考」行（摘要截 240 字，title 为全文）；工具行 `动作名 · 参数摘要`。
- 统计记录页：运行 trace 使用同一 `presentToolCall`，不再直接打印原始参数。
- 旧回合：`upgradeActivity` 从 trace 回填；连 trace 都没有时折叠成“已返回 N 条结果 / 终端会话已启动”，
  旧 JSON 不会重新出现在对话行。
- 契约 §11 增补 `ActivityItem.name/detail/output`，§10 的 `thinking` 帧增补可选 `index`（均不提升契约版本）。
- 模型路由目录补充 `reasoning.efforts/defaultEffort`，模型助手新增「思考强度」；每轮在
  `followup` 之前调用 `agent.model.select(...)` 写入强度（默认 high），不等到 `agent/request`
  才改，否则 Harness 会以“步骤已准备”拒绝。没有思考强度时上游模型不会发送 `reasoning-delta`，
  页面自然没有「思考」行。
