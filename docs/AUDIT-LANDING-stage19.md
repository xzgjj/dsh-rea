# 审计落地状态 · stage-19

基线：`stage-19`（自 `stage-18@e0730a9` 切出，`origin/stage-19` 起点 `dbcd4b6`）。本文逐项记录
`AUDIT-ERROR-v9.1`、`AUDIT-ALGO-v9`、`AUDIT-ARCH-v10` 的落地状态；「已落地」只指代码、测试与
文档同时更新并通过 `npm run ci`，不把计划写成完成。

## 1. 提交

| 提交 | 意图 | 覆盖条目 |
|---|---|---|
| `8f6a8a6` | 会话日志统计改游标增量 | ALGO-04 / MEM-09 |
| `12e7128` | 转录改每会话 NDJSON + 字节预算 | MEM-02 / ALGO-02 |
| `926c48a` | 会话句柄随会话释放 + LRU 上限 | MEM-01 / MEM-04（部分） |
| `260288d` | 空补丁 400，store 空补丁不变状态 | PAR-01 |
| `4f86356` | 单回合只读一次会话 | ALGO-09 |
| `1efda20` | 导入单槽 + 分片解码 | MEM-03 / ALGO-11（部分） |
| `999ef07` | 请求体先看 `content-length` | MEM-03 / ALGO-12 |
| `4bb03c8` | SSE 尊重 `write()` 背压 | MEM-05（部分） |
| `test(host)` | 导入并发与统计游标的回归用例 | MEM-03 / ALGO-04 验收 |

## 2. 逐项状态

### P1

| 条目 | 状态 | 落地内容 | 证据 |
|---|---|---|---|
| MEM-01 句柄生命周期 | ✅ 已落地 | `releaseAgent`（活动回合不动）+ `retireOverflow`（`MAX_LIVE_AGENTS=8`，按 `lastUsed`）+ `DELETE /chat/history`、`DELETE /chat/conversation`、`DELETE /chat/workspace` 释放 | `agent.test.ts` 释放/重建/LRU 两例；`routes.ts` 三处释放 |
| MEM-02 字节预算 | ✅ 已落地 | `state.json` v4 仅元数据；每会话 `conversations/<id>.ndjson`；200 轮/50 会话/120k 字符每轮/4 MiB 每会话/32 MiB 状态；超长轮次截断并置 `truncated` | `history.test.ts` 26 例 |
| MEM-03 导入峰值 | ✅ 已落地 | 单槽并发（忙时 429 `JOB_LIMIT`）；32 KiB base64 切片直写 `wx` 文件；失败删半成品；`content-length` 预检；`chunks` 提前释放 | `imports.test.ts` 6 例（含并发）；`index.test.ts` 403 |
| PAR-01 空补丁 | ✅ 已落地 | 路由要求至少一个类型正确字段，否则 400 `INVALID_REQUEST`；`history.update` 空补丁纯读 | `routes.test.ts` mistyped 例；`history.test.ts` 空补丁例 |
| ALGO-01 客户端派生重算 | ⏸ 不在本车道 | 属 `components.ts` 拆分/memo 化，与并行客户端重构同文件；本车道不触碰 | 见 §3 |

### P2（本轮已处理）

| 条目 | 状态 | 落地内容 |
|---|---|---|
| MEM-09 / ALGO-04 统计全量重扫 | ✅ 已落地 | `LogScan` 游标 + 运行总量；日志缩短时重建；测试断言第二轮只读新增事件 |
| ALGO-02 每轮全量重写 | ✅ 已落地 | 追加走 NDJSON `appendFile`，仅压实/清空/迁移整文件重写 |
| ALGO-09 单回合两次读 | ✅ 已落地 | `answerTurn` 一次 `read`，`historyFromView` 投影 12 轮；测试断言 `read` 只 1 次 |
| MEM-05 SSE 背压 | ◐ 部分 | 泵在 `write()===false` 时等 `drain`/`close`；`streamTurn` 队列本身仍未设上限 |
| MEM-04 门闩表增长 | ◐ 部分 | `releaseAgent` 删除 `turnGates` 键；同会话连续回合的 Promise 链仍未截断 |
| ALGO-06 SSE 队列 `shift()` | ✅ 既有 | `streamTurn` 已用头指针（`75f41ee`），本轮复核不再改 |
| ALGO-11 导入三段内存 | ◐ 部分 | 分片解码消掉整文件 `Buffer`；base64 紧凑串仍驻留（无法在不改请求契约下流式解析） |

### P2（登记，未处理）

`MEM-06` 累加器正文无上限；`MEM-07` 客户端全量 `turns`/无卸载 abort/`MARKDOWN_CACHE` 无预算；
`MEM-08` 损坏副本与 `imports/` 不清理；`MEM-10` `maxOutputChars` 上限过高；`MEM-11` 事件
unsubscribe 未保存；`PAR-02`–`PAR-08`（replay 数值、`lastResult` 枚举、workspace 校验、字符串
长度、静默截断、回答预算、共享校验层）；`ALGO-05` `byCall` 只增；`ALGO-07` 代理对分块；
`ALGO-08` `exec` 跨 chunk UTF-8；`ALGO-10`/`ALGO-12`–`ALGO-14` 已核查、无需改动。

## 3. ARCH-v10 阶段

| 阶段 | 状态 | 说明 |
|---|---|---|
| Phase 0 lint/coverage/版本一致性 | ✅ 已落地 | Biome 2.6.9、coverage ratchet、`verify` 版本比对；见 `dff7bd9`/`5231405` |
| Phase 1 客户端三步纯搬移 | ⏸ 未开始（本车道） | `components.ts` 与并行客户端重构同文件，避免冲突 |
| Phase 2 终态/摘要口径 + 原子写/SSE codec | ⏸ 未开始（本车道） | 同上；`atomic-json` 与 `history` 的原子写可在客户端线合并后统一 |
| Phase 3 Host 侧 MEM/PAR/ALGO | ◐ 本轮完成 P1 与部分 P2 | 见 §2 |

## 4. 验证

- `npm run ci`：typecheck + Biome lint + 52 文件 / 418 例 + coverage + build + verify 全绿。
- 覆盖率：语句 68.99% / 分支 57.00% / 函数 61.70% / 行 71.61%；阈值 68.9 / 56.9 / 61.6 / 71.5。
- 版本：`package.json`、`package-lock.json`、`src/cli/main.ts VERSION`、`CHANGELOG` 顶部均为 `0.2.2`。

## 5. 残余风险

1. `persist` 先删转录文件再写 `state.json`：若写状态失败，元数据会短暂指向已删转录，下次加载该
   会话为空（不崩溃、不丢其它会话）。已在 `REVIEW-stage19-1.md` 记录。
2. `load()` 的 `catch` 覆盖整个解析过程；`loadTurns` 自身吞掉读错误，因此只有 `state.json` 解析
   失败才会隔离，范围符合预期。
3. `streamTurn` 的出站队列仍未按字节限流；本轮只让 socket 写入受背压约束。
4. 客户端 `turns` 全量入 state、卸载不 abort 属 MEM-07，待客户端车道处理。
