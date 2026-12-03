# Stage 18 · 第五轮：在步骤准备前选择思考强度

## 结论

界面代码早已能渲染 `thinking` 帧，但此前插件从未声明思考强度：桌面端全局选择里的 `off` 被原样
继承，DeepSeek 因此不发送 `reasoning-delta`。本轮补齐的是模型选择链路，而不是再改一次渲染。

第一次尝试在 `agent/request` 瀑布里改 `reasoningEffort`，运行时被 Harness 拒绝：

> proposed reasoning effort "high" after step preparation fixed "adapter default";
> use agent.model.select() before step preparation

说明请求阶段已经太晚，必须在步骤准备之前把选择写入会话。

## 对照上游

- 新版 Harness 的 `AgentModel.select(selection)` 会追加一条 `model/selection` 会话事件，步骤准备
  读取该投影，再把 `provider/model/reasoningEffort` 固定进本次请求。
- `installModelSelection` 在新版只负责模型切换提示，不再承担 effort 写入；本插件必须自己调用
  `agent.model.select()`。
- 原先只借用 `agentOptions` 的 provider/model，没有选择事件，于是沿用桌面端默认，可能为 `off`。

## 本轮修改

1. `ModelChoice` 增补 `reasoningEffort?`；模型目录每项增补
   `reasoning.efforts/defaultEffort`，由 Host 通过 `resolveModelInfo` 读取，失败仅降级不报错。
2. 模型助手新增「思考强度」下拉；旧浏览器存档没有 effort 时，自动提升到模型支持的 `high`。
3. Host 在每轮前解析目标路由：优先采用用户选择；否则有 `high` 选 `high`，再退默认值。
4. 每轮 `followup` 之前调用 `agent.model.select(...)`：写入 provider/model/effort，未指定 effort
   时清除上一轮选择，恢复适配器默认；不再触碰 `agent/request`。
5. 单测：选择发生在步骤准备前；下一轮清除强度；存档无强度时提升、非法强度降级。

## 验证

- `npm run typecheck` 通过。
- `npm test`：52 文件 / 406 例全绿。
- `npm run ci:build` + `npm run ci:verify`：`verify: all checks passed`。
- 仍需重启 DeepSeek Harness 后做一次真实回合，确认「思考」行出现且不再报 `agent/request` 错误。
