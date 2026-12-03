# Review 3 · stage-19 文档与契约

范围：`docs/CONTRACT.md`、`docs/ERRORS.md`、`docs/ARCHITECTURE.md`、`docs/testing.md`、
`docs/HANDOFF.md`、`docs/CLI.md`、`CHANGELOG.md`、`AUDIT-LANDING-stage19.md`。

## 结论

通过。代码行为与契约/错误表/测试计数一致；发现的 4 处漂移已在本轮修正。

## 核对项

1. **存储布局**。契约与实现一致：`state.json` v4 仅元数据，转录在
   `conversations/<id>.ndjson`；预算常量与 `history.ts` 的 `DEFAULT_LIMITS` 一致
   （200/50/120k/4 MiB/32 MiB）。`HANDOFF` 的桌面/测试路径已补 `conversations\`。
2. **`StoredTurn.truncated`**。契约新增字段说明；`contract.ts` 为可选布尔，旧数据缺省可读。
3. **导入**。契约表补 429 `JOB_LIMIT` 与单槽语义；`ERRORS` 增同码行；实现
   `saveDroppedFile` 先置 `importBusy` 再 `await`，与文档的“同一时刻一个”一致。
4. **空补丁**。契约表写明“至少一个字段类型正确，否则 400”；`ERRORS` 的旧 `PUT` 行改为
   实际 `PATCH` 行。
5. **测试计数**。`testing.md` 两处（命令区与覆盖基线）均为 52 文件 / 418 例；分项
   `history 26` / `agent 22` / `imports 6` 与 `vitest run` 输出一致；覆盖率四项与
   `npm run coverage` 一致。
6. **CI 描述**。`ARCHITECTURE` 改为 `ci:fast → ci:coverage → ci:build → ci:verify`；
   `CLI` 的 `verify` 行补版本一致性检查。
7. **版本**。`package.json`、`package-lock.json` 根、`main.ts VERSION`、`CHANGELOG` 顶部
   均为 `0.2.2`；`npm run ci` 的 `version matches CHANGELOG` 通过。

## 本轮修正的漂移

| 位置 | 漂移 | 修正 |
|---|---|---|
| `ERRORS.md` | 残留 `PUT /chat/conversations/:id`（契约无此路由） | 换成 `PATCH /rea/api/chat/conversation` 的 400 行 |
| `ARCHITECTURE.md` | CI 仍写 `typecheck → test → build → verify` | 改为五段门禁 |
| `HANDOFF.md` | 只写 `state.json` | 补 `conversations/<id>.ndjson` 与预算 |
| `CONTRACT.md` 配置表 | `dataDir` 只标 `state.json` | 补 `conversations/` |

## 未消除的口径

- 审计原文的行号基于 `main@8d66942`，与 stage-19 已漂移；以
  `AUDIT-LANDING-stage19.md` 的条目状态为准，不逐行回填旧行号。
- `MEM-05` 的“队列阈值”未实现，文档明确标为“部分”，不写成完成。
