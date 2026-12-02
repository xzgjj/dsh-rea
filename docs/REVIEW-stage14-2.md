# stage-14 独立评审 2：架构、错误与资源

结论：**PASS**。无阻断项；P2 均已登记，不影响本轮合并。

评审对象：`main..stage-14` 的 10 个提交 + 工作树。只读代码与单测，未改 `src/`。

## 阻断项

无。

## P1

无。

## P2 / 观察

1. **CLI → host 依赖仍在**（登记，非本轮引入）：`src/cli/{main,analyze,catalog,verify,plan}.ts`
   依赖 `host/config`、`host/exec`、`host/runtime`、`host/rea-adapter`。`docs/ARCHITECTURE.md`
   已如实标注“现状”，并新增规则：只允许复用无状态装配，不得导入路由/JobManager/MCP 挂载。
   下沉到 `src/adapter/` 属后续阶段，不在本轮改。
2. **配置错误退出码未单列**（登记）：坏 `--config` 仍归 2（用法错误），缺 selector 也归 2；
   未知逃逸异常归 5。`docs/CLI.md`/`CONTRACT.md` 已按现状写明，待 owner 确认是否细分。
3. **folder-picker 回退 env 全量透传**（登记）：`folder-picker.ts` 的 PowerShell 回退还保留
   `...process.env`；该进程只弹对话框，不执行分析，未在本轮扩大改动。
4. **`state.json` 增量写**（登记）：仍是全量 `JSON.stringify` + tmp/rename；本轮只补损坏副本
   与失败清理，不改持久化格式。
5. **`components.ts` 3030 行**（登记）：本轮只做派生 memo 与 Markdown 缓存，未拆文件；
   拆分方案见 `docs/AUDIT-ARCH-v9.md` §2.2。

## 已验证

- `ENGINE_MISSING` 仅显式 `provider=ghidra` 且 `ghidraPresent=false` 时触发 503；
  `routes.test` 与 `analyze.test` 均直达该分支，默认 provider 路径不变。
- `exitCodeForError` 映射 2/3/4/5；`analyze` 的 stat 只把 `ENOENT` 当目标不存在，其余转
  `INTERNAL`；probe 失败固定 3；`main.test` 4 例覆盖。
- `history.quarantineCorrupt` 在覆盖前复制 `state.json.corrupt-*.json`；`persist` 失败在
  `finally` 删除 tmp；`history.test` 断言副本内容。
- `imports` 先做 base64 长度预检、只在含空白时 `replace`、解码后再核字节上限；尾点/设备名
  清洗不改变合法文件字节。
- `disposeAgents` 先 abort 全部 `runAborts` 再 dispose；`byCall` 随 50 条 trace 淘汰同步删除。
- `exec` 用 `TextDecoder({stream:true})` 并在 settle flush；不改变退出码与输出上界。
- 未改动 `CONTRACT_VERSION=8`、`ERROR_CODES` 既有值、profile、`cordis.patch.yml` insert 语义、
  路由前缀、MCP `serverName`。

## 实际命令

```text
npm test -- src/cli/main.test.ts src/cli/analyze.test.ts src/host/history.test.ts
npm test -- src/host/imports.test.ts src/host/agent.test.ts src/host/exec.test.ts
npm run typecheck
```
