# Stage 18 · 第五轮：真正请求思考强度

## 结论

界面代码早已能渲染 `thinking` 帧，但此前插件从未在模型请求中声明思考强度，桌面端全局选择里的
`off` 被原样继承，DeepSeek 因此完全不发送 `reasoning-delta`。本轮补齐的是“请求侧”，不是再改一次
渲染。

## 对照上游

- 上游每个 Agent 在 setup 阶段安装 `installModelSelection`，其 `agent/request` 瀑布会把
  `provider/model/reasoningEffort` 写进请求头；没有 effort 时清除继承值。
- 本插件只借用 `agentOptions` 的 provider/model，没有安装这条瀑布，于是继承了桌面端的 `off`。
- 现在在 setup 内注册等价的最小瀑布，只负责 `reasoningEffort`；provider/model 仍由
  `agentOptions` 决定。

## 本轮修改

1. `ModelChoice` 增补 `reasoningEffort?`；模型目录每项增补
   `reasoning.efforts/defaultEffort`，由 Host 通过 `resolveModelInfo` 读取，失败仅降级不报错。
2. 模型助手新增「思考强度」下拉；旧浏览器存档没有 effort 时，自动提升到模型支持的 `high`。
3. Host 在每轮前解析目标路由：优先采用用户选择；否则有 `high` 选 `high`，再退默认值。
4. `agent/request` 瀑布把该强度写入每个模型请求；下一轮未指定时清除上一轮记住的强度。
5. 单测：请求瀑布写入/清除；存档无强度时提升、非法强度降级。

## 验证

- `npm run ci`：51 文件 / 402 例全绿，`verify: all checks passed`。
- 仍未完成视觉验收：需要重启 DeepSeek Harness 让新 `lib` 载入，再用真实回合确认「思考」行出现。
  仅重启对话或只替换 `lib` 不会重装插件监听器。
