# 一致性核对 · stage-19

日期：2026-12-03。基线 `stage-19`，HEAD 含本轮 9 个提交（见 `AUDIT-LANDING-stage19.md` §1）。

## 1. 代码 ↔ 契约

| 断言 | 代码 | 契约 | 结果 |
|---|---|---|---|
| `CONTRACT_VERSION=8` 未变 | `shared/contract.ts` | §1 | ✅ |
| 会话上限 200 轮 / 50 会话 | `history.ts` `MAX_TURNS/MAX_CONVERSATIONS` | §4 对话 | ✅ |
| 单轮 120k 字符 / 会话 4 MiB / 状态 32 MiB | `DEFAULT_LIMITS` | §4 对话 | ✅ |
| v4 布局 `state.json` + `conversations/<id>.ndjson` | `history.ts` | §4、配置表 | ✅ |
| 空补丁 400 `INVALID_REQUEST` | `routes.ts` PATCH | §3 路由表、ERRORS | ✅ |
| 导入忙时 429 `JOB_LIMIT` | `imports.ts` | §3 路由表、ERRORS | ✅ |
| 每会话最多 8 个空闲句柄 | `MAX_LIVE_AGENTS` | 未写进外部契约（内部实现） | ✅ 内部 |
| SSE 背压 | `index.ts writeSse` | 未写进外部契约（传输行为） | ✅ 内部 |

## 2. 文档 ↔ 实测

- `npm run ci`：typecheck / lint / 418 例 / coverage / build / verify 全绿。
- `verify`：`version matches CHANGELOG — changelog 0.2.2 vs package 0.2.2`，`lib is fresh`。
- 计数检索：`testing.md` 无 `406`/`416` 残留，`agent 22`、`history 26`、`imports 6` 与
  `vitest` 输出一致；`CHANGELOG` 测试行同步 418 与四项覆盖率。
- `ARCHITECTURE` 的 CI 描述与 `package.json` 脚本一致；`CLI` 的 `verify` 描述含版本检查。

## 3. 提交 ↔ 审计条目

每个提交只做一件事，文件集合可复核：

- `8f6a8a6`：`agent.ts` + `agent.test.ts`（统计游标）。
- `12e7128`：`history.ts` + `history.test.ts` + `contract.ts`（v4 存储）。
- `926c48a`：`agent.ts` + `agent.test.ts` + `routes.ts`（句柄释放；routes 仅释放相关行）。
- `260288d`：`routes.ts` + `routes.test.ts`（空补丁）。
- `4f86356`：`routes.ts` + `routes.test.ts`（单次读）。
- `1efda20`：`imports.ts`。
- `999ef07`、`4bb03c8`：`index.ts` 两次独立意图（请求体、SSE 背压）。
- 测试补强与文档提交单独成次。

## 4. 未一致项（已登记，不冒充完成）

1. `MEM-05` 队列阈值未实现 → 文档标“部分”。
2. `MEM-04` 同会话 Promise 链未截断 → 文档标“部分”。
3. 客户端 `MEM-07`、`ALGO-01` 与 ARCH Phase 1/2 未开始 → 文档标“不在本车道”。
4. 审计原文行号基于旧基线，不回填；状态表以 `AUDIT-LANDING-stage19.md` 为准。

## 5. 交付前检查

- 工作区仅含本轮文件；无 `.lib-staging`/`coverage/` 入库（均在 `.gitignore`）。
- `git push` 未执行，等待用户明确同意。
