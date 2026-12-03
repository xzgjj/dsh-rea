# stage-18 review 1 — 正确性

范围：`shared/tool-presentation.ts`、`shared/activity.ts`、`contract.ts`、`components.ts`、`trajectory.ts`。

## 结论

对话行现在只输出 `动作名 + 参数摘要`；工具结果/终端横幅只进展开区。截图两例均有单测锁定。

## 发现并已修

1. **摘要优先级**：`selector` 曾排在 `target` 前，`open_binary` 会显示 `main` 而非目标名。已把 `target`
   提前，单测 `picks the primary argument…` 锁定。
2. **空展开行**：工具行没有 `detail/output` 时仍可点开一个空容器。`ActivityRow` 改为收集非空段，
   两段都空时 `expandable=false`。
3. **在途轮次忽略纯思考**：`withLiveRound` 的空白守卫只看 user/text/tools，思考先到时轨迹页不出现。
   守卫加入 `activity.length`。

## 未改（有意）

- 成功结果的 `text` 不再包含结果文本，`output` 保留原始结果；旧回合缺字段时不可展开，符合“旧数据只承诺摘要”。
- `toolPayload` 上限 1200 字，超出加 `…`；完整载荷仍在 `trace`，由统计记录页读取。
