# v3 三轮复审记录（2026-12-02）

范围：工作台布局细化、折叠工作区/会话管理、`@` 文件引用、模型助手（模型目录 + 单轮路由覆盖）。

## 第 1 轮：正确性与边界

检查点：持久化原子性、并发、会话切换、异常输入、任务运行中的互斥。

发现并修复：
- v2 `state.json` 只校验 `turns` 是数组，畸形轮次可能进入 UI → 加载时逐条 `isTurn` 过滤并截到 200。
- `workspace` 来自请求，未限长 → 创建/加载都限制 260 字符，空值回落 `未分组`。
- 任务运行中仍可新建/切换会话、清空对话 → 三处入口加 `busy/sending` 互斥，清空按钮同步禁用。

回归用例：`history.test.ts` 新增「drops malformed turns and clamps workspaces in a v2 file」。

## 第 2 轮：接口契约与真实调用

检查点：`CONTRACT_VERSION`、DTO、路由、错误出口、模型目录来源、真实模型路由。

结论：
- 契约升到 3；`docs/CONTRACT.md` 的路由表补 `GET /models`、`POST /chat/history`、
  `?conversation=`；`ChatRequest` 记录 `conversationId` 与 `model`。
- `/models` 只读 `llm.listProviders()/listModels()`，目录发现失败不阻断页面；实际调用仍由
  `prepareCall` 校验，非法路由统一落 `MODEL_ERROR`。
- 真实实例验证：`GET /rea/api/models` 返回 2 个提供方（`deepseek-official`、`deepseek-account`），
  各 2 个模型；带 `model={provider:'deepseek-official',model:'deepseek-v4-pro'}` 调
  `POST /rea/api/chat` 成功，响应 `model=deepseek-v4-pro`。

## 第 3 轮：一致性、测试与文档漂移

检查点：测试数字、e2e 项、CLI 文档、HANDOFF/code map 是否与实现一致。

结论：
- `npm run ci` 全绿：31 文件 / 175 用例 + build + verify。
- e2e（临时 `rea-e2e` profile，3081）实测：说明文案不存在、标题在内容区居中、工作区默认 38px、
  展开 236px、对话仍占 72%（不含右栏）、模型弹窗有真实提供方/模型、`@ls` 弹出文件并插入、
  真实模型回复与刷新后持久化均通过，页面无 console/pageerror。
- CLI 命令与参数未变，`docs/CLI.md` 不需要改；`docs/testing.md`、`docs/HANDOFF.md` 已同步 v3。

## 剩余已知边界（不阻塞交付）

1. 显式传入不存在的 `conversationId` 时，store 回落到当前会话而不是 404；正常 UI 不会产生该调用。
2. 模型选择保存在浏览器 `localStorage`（键 `drea.model`），不同浏览器 profile 各自独立；未选择时跟随
   Harness 默认。
3. `@` 列表优先把目标路径当目录读取，失败后回落父目录；因此文件目标与目录目标都能列出候选文件。
