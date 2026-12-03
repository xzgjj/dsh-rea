# Stage-17 独立 review #3：接口、文档与漂移

**范围**：`docs/CONTRACT.md`、`docs/CLI.md`、`docs/testing.md`、`CHANGELOG.md`、`docs/AGENT-LOOP-PLAN.md`
与代码/Runtime 的一致性。

## 一致性核对

| 来源 | 事实 | 文档 | 结论 |
|---|---|---|---|
| `CONTRACT_VERSION` | 仍为 8 | 契约头与 v8.2 段均声明“不提升版本” | 一致 |
| `ChatRequest` | `profile?`、`replay?` | 契约 §4 新增两行；CLI 只暴露 `--profile` | 一致 |
| `StoredTurn` | `state?`、`reason?` | 契约 §11 说明写入时机 | 一致 |
| `RunEvent.turn` | `reason?` | 契约 §11 表格已更新 | 一致 |
| 退出码 | `loop` 0/2/3/6 | CLI §8 与 §9 冻结表都改为 `0..6` | 一致 |
| `loop` 端点 | 复用 `POST /rea/api/chat/stream` | CLI §3/§9 与计划 §9 均写明 | 一致（计划已改掉 `/rea/api/loop`） |
| 能力档 | `full/safe-chat/rea-readonly`，创建时注册 | 契约 §4、CLI §3/§9 | 一致 |
| 测试基线 | 46 文件 / 350 例 | testing.md 三处数字同步 | 一致 |

## 发现并已修复

1. 计划文档 S4 仍写 `dsh-rea loop run`、退出码 10/11 与 `/rea/api/loop`，与实现漂移；已改为实际命令、
   `6/3` 与“复用 chat/stream”，并新增“实施结果”表记录与计划的偏差。
2. 契约 v7 段落“失败均隔离旧 handle”与 v8.2 冲突；已就地补注 v8.2 的口径。
3. CLI 冻结表原写“不新增 6”；已改为 stage-17 受控新增 6，并说明 2/3 的归属。
4. 契约头部只写 v8.1 增补；改为 v8.1 / v8.2 增补。

## 可维护性观察

- `routes.ts` 的 `persistPartial` 只依赖 `RouteDeps.history`，不触达 agent 内部，解耦良好；
  `chatStreamTurn` 只做“失败→持久化→重抛”，没有复制 SSE 逻辑。
- `capabilities.ts` 是纯函数 + 一个可选注册，可被未来的 CLI/子代理复用，无需改 Host。
- `loop.ts` 不 import 任何 host 运行时，只借 `isLoopbackHostname` 纯函数，避免 CLI 拉起插件。
