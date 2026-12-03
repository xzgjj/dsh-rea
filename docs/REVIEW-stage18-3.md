# Stage-18 独立 review #3：测试与安全

**范围**：`src/host/jobs-store.test.ts`、`src/host/jobs.test.ts`、`src/host/routes.test.ts`、
`src/host/providers.test.ts`、`src/host/mcp-mount.test.ts`、`src/host/exec.test.ts`、
`src/shared/formats.test.ts`、`src/client/capability-panel.test.ts`、`src/client/locale.test.ts`，
以及 `providers.json` / `jobs.json` 的读写路径。

## 核对结论

| 检查点 | 期望 | 实现 | 结论 |
|---|---|---|---|
| 重启回归 | 「重启后无记忆」必须有可复现用例 | `jobs.test.ts` 用注入 history 构造“上次运行留下 running”，断言回填为 `failed` 且 message 说明重启 | 一致 |
| 磁盘格式 | 坏文件不能拖垮读入 | `jobs-store.test.ts` 覆盖缺失、损坏（隔离为 `.corrupt-<ms>`）、版本不符、坏行丢弃 | 一致 |
| 写入顺序 | 并发完成不能互相覆盖 | 单写队列；测试按顺序 save 后校验最终内容 | 一致 |
| 体积上限 | 200k 文本 × 20 条会把文件写大 | `JOB_HISTORY_TEXT_CHARS = 4000`，用例断言 `truncated` 与保留 `meta` | 一致 |
| provider 优先级 | 环境 > 文件 > 行配置 | `providers.test.ts` 三个方向的用例 | 一致 |
| 非法输入 | 相对路径、未知键、非字符串、坏 JSON 都不能进子进程 | 四个用例分别覆盖，断言 `rejected` 与 `env` 均不含非法值 | 一致 |
| 命令注入 | 不允许拼 shell 字符串 | `exec.ts` 用 `spawn(executable, args, …)`，无 `shell: true`；provider 值只作为 `env` 传入 | 一致 |
| 环境最小化 | 不能把宿主全部环境透给子进程 | `childEnvironment()` 仍是最小白名单，只叠加 provider/`REA_*` 变量 | 一致 |
| 子进程环境 | MCP 与 CLI 两条路径都要有 provider | `mcp-mount.test.ts` 与 `exec.test.ts` 各有一条断言 | 本 review 补齐 CLI 一侧 |
| 选择器一致性 | 选择器不能广告表里没有的格式 | `formats.test.ts` 断言 `PICKER_EXTENSIONS ⊆ FORMAT_ROWS` 的扩展名集合 | 本 review 补齐 |
| 文案覆盖 | 每行、每个 provider、每种状态都要有中英键 | `locale.test.ts` 遍历 `FORMAT_ROWS` / `PROVIDER_IDS` / 三种状态 | 一致 |
| 全量闸门 | 每次修改都能自动跑 | `npm run ci` = fast + build + verify；本阶段最后一轮 50 文件 / 383 用例全绿，verify 全通过 | 一致 |

## 发现并已修复

1. **CLI 环境缺口没有测试**：修好 `providerEnvironment()` 的接线后，`exec.test.ts` 增加
   `childEnvironment merges provider variables over the row defaults`，同时断言 provider 值覆盖
   `JAVA_HOME` 默认值、`GHIDRA_INSTALL_DIR` 仍来自行配置。
2. **选择器与表漂移没有测试**：新增不变式用例后，`.msi` / `.pcap` 这类“能选但无说明”的扩展名会在
   CI 里直接失败。
3. **英文漏译没有测试**：新增 `catalog.caps.*` 的 CJK 扫描用例，防止以后再把中文按钮名写进英文文案。

## 安全核对

- `providers.json` 只接受已知变量名与绝对路径，未知键进入 `rejected` 但不进环境；文件解析失败按空处理，
  不会把异常抛给请求线程。
- provider 值是用户本机路径，仅作为 `env` 传给 REA 子进程，不参与命令行拼接，也不读文件内容。
- `jobs.json` 位于插件数据目录，写入前逐条校验结构；损坏文件改名保留，不会静默删除用户数据。
- 「最近任务」落盘会截断输出文本，但对 `result.meta`（provider、退出码、耗时）原样保留，面板恢复后
  仍能说明任务做了什么。

## 遗留取舍

- 落盘是尽力而为：磁盘错误被吞掉，内存列表仍完整。已在 `docs/testing.md` 与 `docs/CONTRACT.md` 写明，
  避免被读成“保证持久化”。
- `installed` 只做路径存在性探测，不跑 `--version`：与 REA 的 readiness 口径一致，版本问题交给
  `rea doctor`。
- 端到端项 27–29 需要真实重启 Host、真实补装 JAR，属于人工验收清单，不进 CI；CI 覆盖的是同一批
  决策点的单测与契约测试。
