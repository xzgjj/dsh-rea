# 错误模型与异常安全（docs/ERRORS.md）

本文件是 `dsh-rea` 的错误契约：每个公开入口可能抛出什么、在什么条件下抛出、最终以哪个
错误码/HTTP 状态/退出码收口。实现遵循“公开入口统一错误出口”：内部可以抛出，
边界必须转换成 `ReaError` 或固定的 JSON 形状，不允许把原始堆栈直接交给页面。

TypeScript 没有 C++/Rust 的 RAII（Resource Acquisition Is Initialization，资源获取即初始化）。
等价的异常安全手段是：

- 所有需要释放的资源都用 `try/finally` 包裹（文件句柄、临时文件、监听器、AbortController）。
- 子进程/流/定时器通过 `AbortController` 与 `dispose()` 释放；`finally` 中必须 `abort()`、`off()`、
  `clearTimeout()`、`rm(tmp)`。
- 对象只在一个所有者手里，跨边界传 DTO；不让 `catch` 吞掉后继续使用半初始化对象。

## 1. 错误类型

| 类型 | 产生方 | 携带信息 | 出口 |
|---|---|---|---|
| `ReaError` | Host/CLI 业务层 | `code`、`message`、可选 `details` | HTTP JSON / CLI JSON+退出码 |
| `Error` | 第三方、Node API | `message`，可能带路径 | 边界转 `INTERNAL`，只保留 message |
| `AbortError` | `AbortController.abort()` | `name=AbortError` | 任务 `canceled`；SSE 不再写；CLI 5 |
| `AggregateError` | `Promise.any`/DNS 多地址 | `errors[]` | 转 `INTERNAL`，不展开内部地址 |
| `SyntaxError` | `JSON.parse`（state/config/body） | `message` | `INVALID_REQUEST` 或空状态恢复 |

`ERROR_CODES` 的公开值冻结在 `CONTRACT_VERSION=8`；新增只能追加，不能改旧值。

## 2. 公开入口与异常出口

| 公开入口 | 可能抛出 | 触发条件 | 出口 |
|---|---|---|---|
| `POST /rea/api/chat`、`/chat/stream` | `ReaError(INVALID_REQUEST)` | message 空/超长、model 非法、body 非 JSON | 400 + `INVALID_REQUEST` |
| 同上 | `ReaError(JOB_LIMIT)` | 同会话已有运行中的回合 | 429 + `JOB_LIMIT` |
| 同上 | `ReaError(PROVIDER_ERROR)` | 模型/MCP 未就绪、上游拒绝 | 502 + `PROVIDER_ERROR` |
| 同上 | `Error`/`AbortError` | 适配器崩溃、客户端断开 | 500 + `INTERNAL`；断开只 abort，不再写 |
| `GET /rea/api/chat/history` | `ReaError(INTERNAL)` | `state.json`/NDJSON 读取后仍无法构建视图 | 500 + `INTERNAL` |
| `PATCH /rea/api/chat/conversation` | `ReaError(INVALID_REQUEST)` | `title/pinned/archived` 均未通过类型检查 | 400，且不改 `updatedAt`/active |
| `DELETE /chat/history` | 无（幂等） | — | 200 |
| `POST /rea/api/jobs` | `ReaError(INVALID_REQUEST)` | kind 非法、target/selector 非法、body 过大 | 400/413 |
| 同上 | `ReaError(NODE_INCOMPATIBLE)` | Node 版本不满足 | 503 |
| 同上 | `ReaError(REA_NOT_INSTALLED)` | `reaScript` 不存在 | 503 |
| 同上 | `ReaError(ENGINE_MISSING)` | 显式 `provider=ghidra` 且 `ghidraPresent=false` | 503 |
| 同上 | `ReaError(JOB_LIMIT)` | 超过 `maxJobs` | 429 |
| `GET/DELETE /jobs/:id` | `ReaError(NOT_FOUND)` | id 不存在 | 404 |
| `POST /rea/api/files/import` | `ReaError(INVALID_REQUEST)` | name/data 非字符串、base64 非法、空文件 | 400 |
| 同上 | `ReaError(PAYLOAD_TOO_LARGE)` | 原始 base64 或解码后超过 64 MiB | 413 |
| 同上 | `ReaError(JOB_LIMIT)` | 已有导入占用单槽（同一时刻只允许一个） | 429 + `JOB_LIMIT` |
| 同上 | `Error`（`EACCES/ENOSPC`） | 磁盘不可写 | 500 + `INTERNAL` |
| `POST /rea/api/folders/pick` | `ReaError(NOT_SUPPORTED)` | 宿主无目录选择能力 | 501 |
| 同上 | `Error` | PowerShell/Electron 启动失败 | 500 + `INTERNAL` |
| `POST /rea/api/subagents/cancel` | `ReaError(INVALID_REQUEST)` | id 空/非法 | 400 |
| `POST /rea/api/restart` | `Error` | MCP 重连失败 | 500 + `INTERNAL` |
| `GET /rea/api/status` | `Error` | 运行时探测失败 | 500 + `INTERNAL` |
| `rea_web_search` | 无抛出 | 无 query、请求失败 | 返回 `{"error":...}` JSON |
| `rea_web_fetch` | 无抛出 | 非 http(s)、私网、DNS 私网、重定向、超时、超大 | 返回 `{"error":...}` JSON |
| CLI `main` | `ReaError` | 参数/目标/运行时/分析失败 | 退出码 2/3/4/5 |
| CLI `main` | 任意 `Error` | 未归类的逃逸异常 | 退出码 5，stderr 一行 |
| `ConversationStore.load` | 无抛出 | 文件缺失/损坏/版本迁移/NDJSON 截断行 | 空状态或跳过坏行 + `state.json.corrupt-*` 副本；v1–v3 迁移为 v4 |
| `ConversationStore.persist` | `Error`（写/rename 失败） | 磁盘只读、目标被占用 | 向上抛；调用方转 `INTERNAL`；临时文件清理 |
| `POST /rea/api/chat/conversation`（PATCH） | `ReaError(INVALID_REQUEST)` | `title/pinned/archived` 均未通过类型检查 | 400，且不改 `updatedAt`/active |
| `releaseAgent` | 吞掉 `dispose` 异常 | 句柄已自行释放 | 仅删注册表；活动回合不动 |

## 3. 错误码与状态映射

| 错误码 | HTTP | CLI 退出 | 含义 |
|---|---|---|---|
| `INVALID_REQUEST` | 400 | 2 | 请求形状/参数非法 |
| `INVALID_TARGET` | 400 | 4 | 目标不是绝对盘符路径、空串、NUL |
| `TARGET_NOT_FOUND` | 404 | 4 | 目标不存在 |
| `TARGET_NOT_FILE` | 400 | 4 | 目标是目录/设备 |
| `NOT_FOUND` | 404 | 2 | 路由/Job/会话不存在 |
| `METHOD_NOT_ALLOWED` | 405 | 2 | 方法不支持 |
| `FORBIDDEN` | 403 | 2 | Origin/信任栅栏拒绝 |
| `PAYLOAD_TOO_LARGE` | 413 | 2 | body 或导入文件超限 |
| `REA_NOT_INSTALLED` | 503 | 3 | REA 入口脚本缺失 |
| `NODE_INCOMPATIBLE` | 503 | 3 | Node 版本不满足 |
| `ENGINE_MISSING` | 503 | 3 | 显式请求的 Ghidra 未配置 |
| `JOB_LIMIT` | 429 | 5 | 并发的 Job/回合超限 |
| `TIMEOUT` | 504 | 5 | 任务/握手超时 |
| `SPAWN_FAILED` | 502 | 5 | 子进程无法启动 |
| `JOB_NOT_FOUND` | 404 | 2 | Job id 不存在 |
| `NO_MODEL` | 503 | 5 | 模型目录为空/未选择 |
| `PROVIDER_ERROR` | 500 | 5 | REA/MCP/模型返回错误 |
| `MODEL_ERROR` | 502 | 5 | 模型路由/调用失败 |
| `CANCELED` | 409 | 5 | 任务被取消 |
| `INTERNAL` | 500 | 5 | 未归类内部错误；含目录选择能力缺失/启动失败 |

`ENGINE_MISSING` 现在有真实触发点：仅当请求显式 `provider=ghidra` 且运行时未发现 Ghidra；
默认 provider 不受影响，避免“未装 Ghidra 就拒绝所有 Job”。

## 4. 异常安全要点（按入口）

- **HTTP body**：`readJsonBody` 先限字节再解析；超限抛 `PAYLOAD_TOO_LARGE`，在 `finally` 里
  `req.off('close')`，413 先写响应再 `req.resume()`。
- **SSE**：`writeSse` 在 `finally` 中 `generator.return()`、`res.end()`、`off('close')`；客户端
  断开只 `abort()`，不重复写已关闭的 socket。
- **子进程**：`runReaJob` 在 `finally` 清 timer、移除 abort 监听、flush `TextDecoder`；超时/取消
  先 `taskkill /T`，失败再 `kill()`；stdout 超 800 KB 截断。
- **Agent**：`executeTurn` 的 `finally` 释放 `runAborts`/`activeRuns`；`disposeAgents` 先 abort
  全部运行中的 controller，再 dispose handle。
- **持久化**：`persist` 写 `<state>.tmp` 后 `rename`；失败在 `finally` 删除临时文件。损坏文件
  在覆盖前复制为 `.corrupt-<timestamp>.json`。
- **导入**：先做 base64 长度预检，再解码、再校验字节上限；写文件使用 `wx` 独占，失败清理半成品。
- **CLI**：`main` 顶层唯一 catch，`ReaError` 按表映射，未知异常统一 5；`analyze` 内 `stat` 只把
  `ENOENT` 当目标不存在，其余转 `INTERNAL`；probe 失败转 3。

## 5. 回归要求

每个错误分支至少一个用例直达；安全边界必须先断言“拒绝”，再断言“没有发出请求”。
新增公开入口必须在本表补一行，并在 `docs/testing.md` 补对应测试层。
