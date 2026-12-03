# 流式过程显示与轨迹记录的分工（stage-18）

## 0. 结论

对话页的「运行过程」是**摘要流**：一行一个动作，回答“正在想什么 / 跑了什么 / 结果如何”，
默认收起长内容；「轨迹」页与统计页的「对话记录」才是**完整记录**：保留思考全文、工具输入与输出。
两者共用同一份事件源（`session/event` → `RunEvent`），但投影不同，不能把记录字段直接倒进摘要行。

## 1. 上游（deepseek-harness）的做法

| 位置 | 机制 | 证据 |
|---|---|---|
| 思考（Think） | 默认折叠，只显示**最新一行**做实时滚动摘要；展开才把完整推理放进正文流，结算后回到首行摘要 | `packages/client/ui-conversation/README.zh.md:21` |
| 工具行（ToolRow） | 单行：图标/状态点 + 标题 + `·` + **截断的摘要**；有 body/output 或渲染材料才可展开 | `packages/client/ui-tool/src/client/tool/components/ToolRow.tsx:1-18` |
| 展开内容 | IN/OUT 两栏卡片，限高滚动，不占据聊天流 | 同上 `ToolRow.tsx` 注释、`ToolRow.module.css` |
| 工具分发 | 按 wire 名称映射 search/read/shell/write/edit/code/generic，通用卡片兜底 | `packages/client/ui-tool/README.zh.md:15-17` |
| 轨迹 | 独立包 `ui-trajectory`，自己拥有表格/卡片与完整列，不复用聊天行 | `packages/client/ui-trajectory/README*` |
| 详情 | `conversation.details.tool` 是单次调用的全高阅读面，raw fallback 只在那里 | `ui-conversation/README.zh.md:23` |

核心原则：**聊天行只承诺摘要，展开只承诺这一次调用的 IN/OUT；跨轮、可检索、带完整载荷的记录归轨迹。**
我们此前把 `tool/result` 的原文（如 `started terminal session pty-3 …`）直接写进摘要行，
又把 `tool/call` 的原始 JSON 参数当摘要，导致“对话里出现轨迹内容”。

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
- 参数 → 摘要：按 `command / query / question / path / file_path / pattern / url / selector / target` 优先级取主参数；
  `command` 只取首行；压平空白，截断 120 字符；解析失败时用原始串。
- 结果 → OUT：保留原文（去掉 ANSI），截断 1200；摘要行**不再替换**为结果原文。
- 思考 → 摘要：取最后一个非空行，截断 140；展开才给全文。
- 旧数据（无 `name/detail/output`）：`activityFromTurn` 从 `trace` 重建，规则同上。

### 2.3 渲染分工

| 面 | 显示 | 不显示 |
|---|---|---|
| 对话「运行过程」 | 上下文单行；思考尾行；工具动作名 + 摘要 + 状态点；展开该行给 IN/OUT | 跨轮时间轴、完整思考、未展开的工具载荷 |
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
6. 旧历史：无新字段时走 `activityFromTurn` 重建；已有 `activity` 的旧轮按摘要渲染（text 原样、截断）。
7. 回归：截图两张对应场景写成用例——终端启动横幅不得成为摘要；`{"query":"网络通信 加密"}` 必须显示为
   `联网搜索 · 网络通信 加密`；失败调用摘要显示错误首行而非整段输出。

## 4. 测试矩阵

- `tool-presentation.test.ts`：动作名映射（shell/read/grep/web/rea/未知）、参数优先级与 command 首行、
  JSON 解析失败、ANSI/pty 横幅清洗、结果截断、思考尾行。
- `activity.test.ts`：call 行摘要不含原始 JSON；result 行摘要不变、`output` 有值；失败行；旧数据重建。
- `trajectory.test.ts`：轮次携带 `activity`，思考行进入轨迹、助手预览不受影响。
- 对话行渲染（`components.ts`）依赖 `typecheck` 与截图场景（终端横幅、搜索 query）；目前没有 DOM 快照脚手架，
  不虚构快照用例。

## 5. 实施结果（2026-12-03，stage-18）

- `npm run ci` 全绿：47 文件 / 361 例，`verify: all checks passed`。
- 对话页：工具行 `运行命令 · python -X utf8 -c "…"`、`联网搜索 · 网络通信 加密`；终端启动横幅与搜索结果 JSON
  只出现在展开后的 OUT，不再顶替摘要。
- 轨迹页：新增「思考」行（摘要截 240 字，title 为全文）；工具行 `动作名 · 参数摘要`。
- 统计记录页：运行 trace 使用同一 `presentToolCall`，不再直接打印原始参数。
- 旧回合无 `activity` 时由 `activityFromTurn` 重建，`text` 为摘要；展开区缺失 `detail/output` 时行不可展开。
- 契约 §11 增补 `ActivityItem.name/detail/output`（可选，不提升 `CONTRACT_VERSION`）。
