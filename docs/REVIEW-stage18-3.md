# stage-18 review 3 — 一致性与漂移

## 结论

代码、契约、测试基线、研究文档四处一致；`npm run ci` 47 文件 / 361 例全绿，`verify` 通过。

## 核对

- **类型单一来源**：`activity.ts` 的 `ActivityItem` 改为 `ActivityView` 别名，字段不再两处维护。
- **契约 §11**：`ActivityView` 增补 `name/detail/output`（可选），说明对话摘要与轨迹/记录载荷分工；
  `CONTRACT_VERSION` 仍为 8。
- **测试文档**：`docs/testing.md` 新增“对话摘要 vs 轨迹载荷”必配用例，基线改为 47/361。
- **研究文档**：`docs/STREAM-PRESENTATION.md` 增补实施结果，并删除未落地的 `components/render` 快照承诺。
- **gitignore**：白名单加入 `STREAM-PRESENTATION.md` 与 `REVIEW-stage18-*.md`。

## 漂移检查

- 截图 1：`terminal` 行显示命令摘要，pty 横幅在 OUT —— 用例 `keeps the argument summary…`。
- 截图 2：`运行命令 · Error: tool call aborted` 由失败首行生成 —— `toolRowText(ok:false)`。
- 轨迹页思考行、统计页 trace 摘要均走同一 `presentToolCall`，无第二套格式化逻辑。
