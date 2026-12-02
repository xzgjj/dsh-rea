# v8 三轮 Review 与一致性核对（REVIEW-v8）

> 范围：`dsh-rea` v8 改造（独立轨迹页、控件回对话页、对话内流式与助手页脚、契约 v8、RunEvent
> `context`/`thinking`/`at`）。时间：2026-12-02。执行方式：同一 agent 在实现过程中按规范自检，
> 代码写完后**逐轮**做三轮独立 review，再核对一致性与漂移，最后更新主文档。
> 证据：`npm run ci` 全绿（36 文件 / 249 例 + build + verify）；提交见文末。

## 0. Review 口径

| 轮次 | 检查重点 | 依据 |
|---|---|---|
| 第 1 轮 | 契约与语义：事件字段、回合结算、注入项、时间与宽度算法 | `docs/CONTRACT.md` §2/§11、`src/shared/contract.ts`、`src/host/agent.ts` |
| 第 2 轮 | UI/交互/可访问性：页签归属、控件位置、流式状态、文案与本地化 | 用户三张截图描述、`docs/WORKBENCH-CHAT-UX.md`、`components.ts`/`styles.ts`/`locale` |
| 第 3 轮 | 质量/可维护性/测试：纯函数边界、死代码、文档计数、可回归性 | `docs/testing.md`、`activity.ts`/`trajectory.ts`、测试输出 |

## 1. 第 1 轮：契约与语义

**结论：通过，修正 4 处。**

| 编号 | 发现 | 严重度 | 处理 |
|---|---|---|---|
| R1-1 | `trajectory.ts` 里 `roundShare` 未被生产代码使用，且兜底权重 1000ms 与 `assignWidths` 的“均值兜底”冲突，形成第二套宽度算法 | 中 | 删除该死导出与对应断言，宽度只保留 `assignWidths` 一条路径 |
| R1-2 | 在途轮次只累计 `calls`，`steps` 仍取旧值，头部「子调用」在运行中停住 | 低 | `LiveRoundInput` 增加 `steps`，取 `max(stored, live)`；组件传 `runStats.steps` |
| R1-3 | 在途轮次要求“有正文或有工具”才出现，问题发出后的前几百毫秒轨迹页看不到新一轮 | 中 | 改为“有问题/正文/工具任一即出现”；问题已发出时卡片先显示「运行中……」占位，空快照仍忽略 |
| R1-4 | `roundPreview` 把「运行中…」「（没有回复）」写死为中文，英文界面会漏中文 | 中 | 改为 `roundPreview(round, labels, limit)`，由组件传 `run.running` / `chat.noReply` |

**核对通过、未改动的点：**

- `context` 帧在 `turn(start)` 之后、首个 `step` 之前发出；`thinking` 只累加展示，`reply` 仅由文本块拼接。
- 所有 `RunEvent` 帧带 `at`；`stats` 帧仍为最后帧，结算顺序未变。
- `formatElapsed`：0ms → `1秒`，负数/NaN → `—`，`21分35秒` 与用户给的样子一致。
- `ChatResponse.context` 与 `StoredTurn.context` 同一份数据，离线回放不另造注入项。

## 2. 第 2 轮：UI / 交互 / 可访问性

**结论：通过，修正 3 处。**

| 编号 | 发现 | 严重度 | 处理 |
|---|---|---|---|
| R2-1 | 轨迹时间轴分段的文本写死 `` `第${index}轮` ``，英文界面仍是中文，且与卡片标题用两套写法 | 中 | 分段与标题统一走 `tr('traj.round', { index })` |
| R2-2 | `.drea-controls` 只设 `padding: 8px 0 0`，窄宽度下输入框/按钮贴边被裁 | 低 | 加 `box-sizing: border-box` 与左右 6px 内边距 |
| R2-3 | `view.run` / `view.records` 在 v8 已无入口，却仍留在 `locale.ts` 与 `zh/en.json` | 低 | 删除两键，中英与 JSON 同步；`locale.test.ts` 仍通过 |
| R2-4 | 「运行」按钮直接 `startJob/waitForJob` 并渲染 `JobCard`，分析不在对话里、结果也不是对话回答 | 高 | 改为把控件组合成一条用户消息走 `chat/stream`；Agent 调 REA 工具，助手回答即结果；`runJob` 仅保留旧 `ops` 兼容路径 |

**逐项对照用户要求：**

1. 轨迹独立成页：`轨迹` 页只渲染时间轴 + 轮次卡片，不再出现目标路径/操作/引擎/运行/清空对话。
2. 控件回对话页：`chatScroll + analysisControls + composer` 的 `.drea-chat-stack`，目标/操作/引擎/运行/清空对话都在对话页。
3. 点分析后流式：沿用 `POST /rea/api/chat/stream`，对话页内联「上下文注入 / 思考 / 工具」，结果写回同一轮。
4. 助手不显示 `deepseek-flash`：`TurnRow` 不再渲染 `model`；完成页脚 `已完成，用时 X`，流式中显示 `深度求索中，用时 X`。
5. 轨迹样式：顶部「时长 · 轮次 · 调用 · 子调用」，每轮固定五行（系统/用户/上下文/工具/助手），与图 3 同构；对话内样式按图 2 内联，不混用。

**可访问性核对：** 时间轴 `role="img"` 带 `aria-label`；分段 `title` 与卡片标题一致；错误条 `role="alert"`、
提示条 `role="status"`；按钮文案来自词典，无纯图标按钮新增。

## 3. 第 3 轮：质量 / 可维护性 / 测试

**结论：通过，修正 2 处，登记 1 项技术债。**

| 编号 | 发现 | 严重度 | 处理 |
|---|---|---|---|
| R3-1 | 在途轮次新增 `steps` 与“仅问题也要出现”后，原测试只测了有正文的场景，缺回归点 | 中 | `trajectory.test.ts` 增补 pending 轮次与 `steps` 断言（仍为 1 个用例内多断言，总计 6 例） |
| R3-2 | `testing.md` 仍写 245 例、`trajectory` 5 例、契约 22 例，与实测漂移 | 中 | 改为 247 例、6 例、23 例；随后补「运行」按钮 2 例，总 249 例；`CONTRACT.md` §11 同步 |
| R3-3 | `components.ts` 仍约 2000 行，线程、控件、轨迹、统计、抽屉混在一个工厂里 | 低（债） | 本轮不拆，避免行为回归；登记为后续「按面板拆分」任务，纯函数已先行抽出 `activity.ts` / `trajectory.ts` |

**质量核对：**

- 新增逻辑都是纯函数（活动投影、轨迹分组/宽度/在途轮次），无 DOM、无计时器副作用。
- 组件里唯一的计时器是每秒刷新「用时」，`sending` 结束即清理；`liveStartedAt=0` 时不会出现负数。
- 错误路径：分析失败仍走既有 `ApiError` → 对话错误条；轨迹页不吞错误。
- 测试分层：纯函数单测 → `routes.test.ts`（Host 映射）→ `test/http.integration.test.ts`（真实 HTTP）；
  本次改动没有新增 Host 接口，因此不需要新 E2E 脚本，只更新验收清单。

## 4. 一致性与漂移核对（Review 后）

| 契约/文档 | 代码事实 | 结论 |
|---|---|---|
| `CONTRACT_VERSION = 8`；`/status.contractVersion` 断言 8 | `src/shared/contract.ts` 常量 8；`routes.test.ts`、HTTP 集成测试断言 8 | 一致 |
| §2 页签「对话 / 轨迹 / 统计」，控件只在对话页 | `components.ts` 三页签；`trajectoryPanel` 无表单；`analysisControls` 在 `chat-stack` | 一致 |
| §11 `RunEvent` 六类 + `at` | `agent.ts` 发 `turn/step/tool/context/thinking/stats`，均带 `Date.now()` | 一致 |
| `ContextItem` 五类 id | `agent.ts` 固定 `system/session/workspace/model/tools` | 一致 |
| 助手页脚规则 | `TurnRow` 仅在非流式且有 `stats.durationMs` 时渲染 `chat.doneWithTime` | 一致 |
| `docs/testing.md` 基线 | `npx vitest run` → 36 文件 / 249 例 | 一致（已改） |
| `docs/CLI.md` 命令与参数 | `src/cli/*` 与 `bin/dsh-rea.mjs`；`verify` 全过 | 一致（待 owner 确认措辞） |
| `docs/AGENT-DESIGN.md` 输入/注意力/输出 | `agent.ts` 的 context、reasoning 隔离、事件投影 | 一致 |

**未发现漂移的行为：** 目标路径校验、选择器白名单、MCP 挂载、信任栅栏、取消/停止结算、工作区抽屉、
对话搜索均未在本次改动中触碰；`git diff` 仅涉及上述文件。

## 5. 遗留与待确认

1. **契约与 CLI 需 owner 确认**：三页签命名、控件归属、助手页脚文案、`RunEvent` v8 字段、`CLI.md`
   的参数表与示例。确认前按本文档实现，不再擅自改形。
2. **REA 解析受环境限制**：本机受限终端触发 Windows 原生自检（protected DACL），`analyze` 返回
   `PROVIDER_ERROR`；改用 Ghidra 12.2 headless 直接分析同一文件已成功（14,053 函数 / 213,170 符号），
   见 `samples/micro-report.md`。插件 CLI 路径仍需从 DSH 桌面或普通用户令牌终端复跑。
3. **UI 截图未生成**：`.e2e/` 需在真实桌面/Edge 会话里跑，本轮只做了构建与契约级验证；截图命名见
   `testing.md` §4。
4. **`components.ts` 拆分**：登记为后续任务，不影响本次验收。

## 6. 提交与验证记录

- `3549bc3` feat(agent)：上下文注入、思考事件、事件时间戳。
- `4081ceb` feat(ui)：对话/轨迹/统计三页签，轨迹独立、控件回对话页。
- 本轮 review 修正（轨迹在途轮次、本地化、死代码、文案键、文档计数）随后提交。
- 每次提交前 `npm run ci` 全绿；最终一次：typecheck + 36 文件 / 249 例 + build + verify 全过。

