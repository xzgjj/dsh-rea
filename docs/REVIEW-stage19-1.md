# Review 1 · stage-19 代码正确性

范围：`8f6a8a6`..`4bb03c8`（统计游标、history v4、句柄释放、空补丁、单次读、导入、请求体、SSE）。
方法：逐文件读 diff 与落盘/释放路径，对照审计条目；只记会影响行为或资源边界的问题。

## 结论

通过。未发现会导致数据丢失、串行被破坏或内存无界增长的新缺陷；两项残余风险已记录并由文档
承接（§风险）。

## 检查项与发现

1. **`releaseAgent` 的无句柄分支删除 `turnGates`**（`agent.ts:344-350`）。删除前先查
   `activeRuns`，且 JS 单线程下检查与删除之间没有 `await`；无活动回合时留下的 gate 只可能是
   已 settle 的旧链，删除安全。**通过**。
2. **`retireOverflow` 的淘汰边界**（`agent.ts:362-370`）。`ensureAgent` 先 `set` 再调用，
   `excess = size - 8`；候选排除 `keepId` 与活动回合，`Promise.allSettled` 不会因单个 dispose
   失败中断。**通过**。
3. **NDJSON 落盘顺序**（`history.ts:682-698`）。`persist` 先删待移除转录、再按 `rewrites`/
   `pendingAppends` 写会话，最后原子替换 `state.json`。若最后一步失败，内存已更新、磁盘元数据
   仍旧，下次加载以 NDJSON 为准，不会崩溃；但已删转录无法回滚，对应会话变空。**接受**，
   见 `AUDIT-LANDING-stage19.md` §5.1。
4. **`loadTurns` 超限只登记 `rewrites`**（`history.ts:677-679`）。非迁移路径不会立即压实，
   文件里的多余轮次会留到下一次 `persist`；读取时仍按 200 轮截断，不越预算。**接受**（延迟压实，
   非泄漏）。
5. **`load()` 的 `catch` 范围**（`history.ts:641-649`）。`loadTurns` 内部已吞掉读错误，能进入
   `catch` 的只有 `state.json` 解析/结构错误，隔离范围符合设计。**通过**。
6. **统计游标的失效条件**（`agent.ts` `stats()`）。`list.length < cursor` 时重置；若 Harness
   原地替换同长度日志则游标无法察觉。当前 Harness 只追加，**接受**并登记为残余风险。
7. **导入分片对齐**（`imports.ts:92-103`）。`compact.length % 4 === 0` 且 `DECODE_CHUNK` 为 4 的
   倍数，每个切片可独立 base64 解码；`handle.write` 依赖文件当前位置顺序写，未并发写同一
   handle。**通过**。
8. **空补丁的双层防御**（`routes.ts` PATCH 分支、`history.update`）。路由先按 `typeof` 收集，
   零字段直接 400；store 对直接调用者返回当前视图，不写盘、不动 `activeId`。**通过**。
9. **SSE 背压等待**（`index.ts:366-381`）。`write()===false` 后注册 `drain`/`close` 二选一，
   回调内注销两个监听；`finally` 仍会 abort 生成器并 `end()`。**通过**。
10. **`readJsonBody` 预检**（`index.ts`）。`Number(content-length)` 对缺失头为 `NaN`，走原有
    分块计数；声明值偏小仍受流式 `size` 上限约束。**通过**。

## 风险（接受，不阻塞）

- `persist` 删除先于状态替换（§3）。
- `stats` 依赖“日志只追加”（§6）。
- `streamTurn` 队列仍无字节上限，仅 socket 写入受背压（MEM-05 部分）。
