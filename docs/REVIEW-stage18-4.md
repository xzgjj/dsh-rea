# stage-18 review 4 — 思路链对齐（ReasoningRow / ToolRow / 块序）

## 结论

按上游完整机制而不是截图改：思考是 assistant 的 reasoning 块，按 `index` 分行、按流序与工具交错；
工具行只由参数推导摘要。`npm run ci` 47 文件 / 365 例全绿。

## 对齐点

| 上游 | 本项目 |
|---|---|
| `ReasoningRow` 运行中取最新非空行、结算取首行 | `thinkingTail` / `thinkingHead`，按 `state` 切换 |
| reasoning 块带 `index`，同 step 多块分行 | `RunEvent.thinking.index` → `thinking-<turn>-<step>-<index>` |
| 块按流序与 tool-call 交错 | 行只在首次 delta 时追加，后续 delta 原地合并 |
| bash 摘要先 description 后 command | `SUMMARY_KEYS` 调整并加用例 |
| IN 为美化 JSON | `toolInputPayload` 2 空格缩进、1200 截断 |
| 旧日志不得泄露 raw | `upgradeActivity`（trace 回填）+ `legacyTextSummary`（无 trace 折叠） |
| 上下文每条一行、带 provenance | 每注入项一行 `context-<id>` |

## 未对齐（有意）

- 上游标题是英文 `Think/Search/Bash`；本项目按用户语言用「思考/联网搜索/运行命令」。
- 上游上下文行可展开正文；本项目 `ContextItem` 只有 label/detail，暂不虚构正文。
- 工具卡片（TerminalBlock/WebBlock）尚未移植，展开仍是 IN/OUT 文本；载荷完整，视觉后续再做。
