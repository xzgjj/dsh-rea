# stage-18 review 2 — 边界与回归

## 结论

纯函数模块对畸形/超长输入全部有界，且不改输入；投影只读事件。

## 检查项

| 场景 | 行为 | 用例 |
|---|---|---|
| 参数不是 JSON | 整体压平成一行 | `toolArgumentSummary('plain text')` |
| JSON 数组/标量 | 退回首行文本 | `parseArguments` 返回 null |
| 主参数为空串 | 继续尝试下一键；全空返回 `''` | `{"command":"  "}` |
| 结果含 ANSI/回车 | 清理后进 `output`；摘要不变 | `toolPayload` + activity 终端例 |
| 失败结果为空 | 退化为 `摘要 · 失败`，不产生空行 | `toolRowText` |
| 思考只有空行 | 尾行为 `''`，行仍存在 | `thinkingTail` |
| 40 行上限 | 保留最新 40 条 | `bounds the row list…` |
| 持久化旧轮 | `activityFromTurn` 重建摘要；无 detail 不可展开 | `settles running rows…` |

## 风险

- 每行最多 `detail+output ≈ 2400` 字，40 行上限使单轮增量可控；历史文件容量上限仍由 `history.ts` 负责。
- 终端横幅型结果被归入 `output`，不会污染摘要，也不会被丢弃。
