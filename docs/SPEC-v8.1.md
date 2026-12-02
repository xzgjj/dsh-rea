# REA 工作台 v8.1 设计与验收 SPEC

> 状态：已完成（2026-12-02）。本文件冻结本轮改动范围，避免 UI、Host 与文档漂移。
> 验收证据：`npm run ci` → 41 文件 / 279 例 + build + verify；桌面实机截图
> `.e2e/v8-chat-ui.png`、`v8-traj-ui.png`、`v8-stats-ui.png`、`v8-activity-live.png`、
> `v8-activity-collapsed.png`、`v8-activity-expanded.png`；`docs/REVIEW-v8.md` §7 四轮 review。
> 契约版本仍为 **8**：本轮只补齐 v8 已批准页面形态与子代理观察面，不引入破坏性 DTO 变更。

## 1. 用户确认的形态

1. **对话页**左右分栏：左侧对话约 78–80%，右侧分析设置约 20%。
   目标路径、选择、操作、分析引擎逐行位于右上设置栏；底部是紧凑的「运行」小按钮。
   运行摘要（`N 轮 · N 步 · tok/s · token 总量 · 缓存命中 · 上下文占用`）下移到 composer 下方并随流式事件刷新；对话页不提供「清空对话」。
   “运行轨迹”不再作为右栏摘要行出现，模型加载/调用过程仍以流式行内展示。
   **运行过程复用 Harness 的 step-summary 折叠机制**：运行中助手行顶部默认展开
   「上下文注入 / 思考 / 工具」行；回合结算后自动折叠为「已完成，用时 X · N 条过程」，
   点开才显示明细。Host 与页面共用 `shared/activity.ts` 纯投影，并把同一组行写入
   `StoredTurn.activity`，重开会话仍可离线回放。
2. **分析引擎**改为下拉，不再手写：`自动（模型判断）` 与已配置引擎；`自动` 由模型决定。
3. **轨迹页 / 统计页**不显示输入框，内容占满整页；仅对话页有 composer。
4. **轨迹页**按 DSH 轨迹页形态左对齐：时长 / 轮次 / 调用 / 子调用；每轮“系统 / 用户 / 上下文 / 工具 / 助手”用不同颜色标签；工具行截断，不再撑高卡片。
5. **统计页**右侧新增“子代理”栏，展示名称、任务描述、状态、层级；运行中的子代理可手动关闭。
   无子代理时只显示「暂无子代理。」；轮询失败保留上一次快照，不把 `no route` 等路由错误渲染成红字。管理形态对标 DeepSeek Harness。
6. **子代理策略**：默认委派深度 1（子代理不再委派），同一主 Agent 最多并行 3 个；面板显示当前树与实际状态。
7. **全局对齐**：工作台页签、轨迹、统计、对话内容从居中改为左对齐，不再使用 860px 居中列。
8. **契约一致性**：页面 `CONTRACT_VERSION=8` 必须与 `/rea/api/status.contractVersion` 一致；页面每 5s 以 `no-store` 轮询状态，Host 重载后无需刷新页面即可自愈，真实不一致时仍显式告警。

## 2. 模块边界

| 层 | 模块 | 职责 |
|---|---|---|
| 共享 | `src/shared/contract.ts` | `SubagentView` / `SubagentListView` / `ActivityView`，无 UI 依赖 |
| 共享 | `src/shared/activity.ts` | 运行过程纯投影：`applyActivity / settleActivity / activityFromTurn`，Host 与页面共用 |
| Host | `src/host/subagents.ts` | 将 DSH `subagents` 服务投影为页面 DTO；列表与中断 |
| Host | `src/host/routes.ts` | `GET /rea/api/subagents`、`POST /rea/api/subagents/cancel`，统一错误出口 |
| Host | `src/host/index.ts` | 从 `ctx.get('subagents')` 注入服务，不把 Harness 对象泄给页面 |
| Client | `src/client/subagents.ts` | composer 归属、子代理排序，纯函数 |
| Client | `src/client/components.ts` | 设置栏、轨迹、统计 + 子代理栏；拖拽监听 / 浮层 / `@path` 插入；只经 DTO/SSE |
| Client | `src/client/markdown.ts` | 助手正文 Markdown 纯解析器；不做 HTML 注入 |
| Host | `src/host/imports.ts` | 拖拽文件落盘：base64 校验、大小上限、Windows 文件名清洗、独占写入与重名重试 |
| Client | `src/client/styles.ts` | 左对齐、双栏、角色色标、占满页、Markdown 块级排版与拖拽浮层 |

页面不直接调用 DSH 服务，不依赖 Harness 内部对象；Host 是唯一适配层。

## 3. 数据契约

```ts
interface SubagentView {
  id: string                  // Session id
  name: string                // 相对根的路径，缺省用 id
  description?: string        // 创建标签
  status: 'running' | 'inactive' | 'diagnostic'
  depth: number               // 直接子代理为 1
  reason?: 'corrupt' | 'unsupported' | 'unavailable'
  hasChildren: boolean
}

interface SubagentListView {
  supported: boolean
  subagents: SubagentView[]
  maxDepth: number            // 页面策略，固定 1
  maxParallel: number         // 页面策略，固定 3
  reason?: string             // supported=false 时说明
}

interface ActivityView {
  id: string
  kind: 'context' | 'thinking' | 'tool'
  label: string               // 上下文注入 / 思考 / 工具名
  text: string                // 摘要或工具结果
  at: number                  // epoch ms
  state: 'running' | 'done' | 'failed'
}
```

`ChatResponse.activity` 与 `StoredTurn.activity` 均为可选数组；旧回合没有该字段时，页面从
`context + trace` 重建上下文与工具行。Host 与页面共用 `shared/activity.ts`，所以持久化内容
与流式内容逐行一致。

- 列表来源：`subagents.listDescendants(rootSessionId)`；只读 catalog，不激活子代理。
- 关闭来源：`subagents.interrupt(id, { kind: 'user' })`；只停止该子代理当前轮次，不取消主 Agent。
- 服务不可用：`supported:false` + reason，不伪造数据。
- 未知 conversation：不读全局，返回空列表；错误走统一 `failure()`。

## 4. 验收清单

- [x] 对话页双栏，设置栏在右上，字段逐行；窄屏堆叠。
- [x] 引擎下拉含“自动”；选自动时消息不写死 `ghidra`。
- [x] 轨迹/统计页无 composer，内容占满。
- [x] 轨迹角色标签五色，正文左对齐；工具行 ≤200 字且单行省略。
- [x] 统计右侧子代理栏；运行/空闲/诊断三态；关闭调用真实 interrupt。
- [x] 子代理默认深度 1、最多并行 3 写入 Agent 策略与文档。
- [x] 页面契约 8 与 Host 契约 8 一致（重载后实机 `/status` 断言）。
- [x] 单测 + 集成 + E2E；`npm run ci` 全绿；三轮 review；文档无漂移。

### 4.1 实机断言（2026-12-02，桌面 `Page.reload` 后）

- 对话右栏宽 22%；引擎选项 5 个，含「自动判断（模型选择）」。
- 轨迹 composer 0、设置表单 0；统计 composer 0；子代理栏宽 27%。
- `/rea/api/status.contractVersion = 8`；`/rea/api/subagents` 返回真实 DTO。

### 4.2 拖拽与 Markdown 追加验收（2026-12-02）

- [x] `POST /rea/api/files/import` 只接受 POST；成功返回 `{path,name,bytes}`，GET 为 405。
- [x] `.exe` 12 字节样本经页面拖拽导入后，磁盘文件字节完全一致（`4D-5A-90-00-03-00-00-00-04-00-00-00`）。
- [x] 真实 `samples/micro/micro-2.0.15/micro.exe`（12,882,432 字节）经导入端点写入后，源与副本
  SHA-256 均为 `77a8b925c885702b5605b4aebb8e77c7b15e5b03beeb14b7aa7e12b2b8d4ef3f`。
- [x] 路径穿越、控制字符、Windows 非法字符被清洗；空文件与非法 base64 返回 `INVALID_REQUEST`，超限返回 `PAYLOAD_TOO_LARGE`。
- [x] 拖入时全页浮层出现；松手后 composer 追加 `@<绝对路径>` 并提示「已加入 1 个文件」。
- [x] DSH Harness 原生的 png/jpeg/webp/gif 属于本实现超集的子集；本实现不按扩展名过滤。
- [x] 助手回答渲染出 `<p>` / `<li>` / `<strong>` / `<code>`，`white-space: normal`；实机断言 2 段、3 列表项、4 处加粗、1 处行内代码。
- [x] 系统提示不再要求「纯文本、不加粗、不用标题」；Markdown 解析对 `REA_KUNA_COMMAND` 等下划线标识不产生斜体。
- [x] `npm run ci` → 41 文件 / 279 例 + build + verify 全绿。

## 5. 明确不做

- 不改 DSH 全局子代理容量设置（不写用户 profile）；插件在其 Agent 提示中约束深度 1 / 并行 3。
- 不把 DSH 内部对象、Session 事件原样透给浏览器。
- 不把轨迹页重新塞回对话流，也不把设置表单搬去轨迹页。

