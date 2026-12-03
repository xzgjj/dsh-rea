# stage-16 review 3：测试有效性（test effectiveness）

范围：`src/host/ask-user.test.ts`（新增 11 组断言块）、`src/host/routes.test.ts`（新增 2 例）。

| # | 检查点 | 结论 |
| --- | --- | --- |
| 1 | 参数解析正例含 `multi_select` 归一与空 options 丢弃 | 覆盖 |
| 2 | 七类非法入参逐一断言码为 `INVALID_ARGUMENTS` | 覆盖（循环断言，夹具本身合法，不会自相掩盖） |
| 3 | `plan-review` 的 approve 不在选项 / 缺 detail | 覆盖 `BAD_INTENT` 两条 |
| 4 | 答案语义：标签、多选 + custom、自由文本、跳过 | 覆盖 |
| 5 | 答案违规七类（数量/id/未知标签/重复/单选多标签/单选 custom+selected/空白 custom） | 覆盖；`two labels on single` 用具名选项 `x/y`，不会先命中「重复标签」规则 |
| 6 | 帧协议：requested → answered → not-pending | 覆盖，且断言 `question/resolved` 的 `outcome` |
| 7 | `bad-response` 保留挂起项后仍可关闭 | 覆盖 |
| 8 | 预中止不发帧、撞号不覆盖、`cancelAll` 结算全部 | 覆盖 |
| 9 | 注册形态：有 tools 注册一次、无 tools 静默、注册抛错静默 | 覆盖 |
| 10 | 工具输出：成功为紧凑 JSON，失败为 `{error:{name,code,message}}` | 覆盖（逐字断言） |
| 11 | HTTP：拉取挂起帧、回填成功、非法答案 400、缺参 400、错误方法 405 | 覆盖 |
| 12 | 页面行为（单选自动前进、Enter/IME、分页） | **未自动化**：静态 HTML 只做语法校验，行为按 `docs/ask-question-card.html` 手工清单验收（打开 → 单选自动前进 → 多选切换 → 自定义互斥 → 跳过 → 末题提交 → 关闭）。缺口如实记录，不写成已测 |
