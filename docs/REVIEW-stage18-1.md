# Stage-18 独立 review #1：语义与正确性

**范围**：`src/host/jobs.ts`、`src/host/jobs-store.ts`、`src/host/routes.ts`、`src/host/providers.ts`、
`src/host/exec.ts`、`src/host/analysis.ts`、`src/shared/formats.ts`、`src/shared/contract.ts`。
对照 `src/client/components.ts` 的消费方式与 `docs/CONTRACT.md` §3.3。

## 核对结论

| 检查点 | 期望 | 实现 | 结论 |
|---|---|---|---|
| 重启后「最近任务」 | 终态任务重新出现 | `JobManager#hydrate()` 首次 `list/get/cancel` 时读 `jobs.json`，回填后只执行一次 | 一致 |
| 重启前 `running` | 不能永远显示运行中 | `#restore()` 记为 `failed`，`INTERNAL`，message 含 `restarted` | 一致 |
| 写入原子性 | 不能半截文件 | `.tmp` + `rename`，单写队列串行 | 一致 |
| 损坏文件 | 不能让下次写入覆盖证据 | 解析失败改名为 `jobs.json.corrupt-<ms>` 后再返回空 | 一致 |
| 版本不符 | 不能把旧结构当新结构 | `version !== 1` 直接当空历史，不隔离 | 有意取舍（见下） |
| 逐行校验 | 单条坏行不能拖垮整表 | `asJobView()` 逐条过滤，坏行丢弃 | 一致 |
| 路由调用 | 三个 handler 必须 await | `routes.ts` 的 list/get/cancel 全部 `await` | 一致 |
| 历史体积 | 不能随 `maxOutputChars` 膨胀 | 落盘每条只留 4000 字符并标 `truncated`，保留 `result.meta` | 一致 |
| provider 优先级 | 环境 > 文件 > 行配置 | `resolveProviders()` 三段 `??`，与文档一致 | 一致 |
| provider 校验 | 相对路径、未知键、非字符串不能进子进程 | 文件解析逐键校验；环境值也过 `pickValue` 绝对值检查 | 一致 |
| 泛化 `REA_*` | 已知 provider 变量不能被泛化路径绕开校验 | 已知键先解析，泛化循环里 `continue` | 一致 |
| MCP 子进程 | provider 变量必须进 `env` | `mcp-mount.ts` 的 `providerEnv` 展开进 `spawn` 选项 | 一致 |
| CLI 子进程 | 与 MCP 同一份环境 | `providerEnvironment()` 统一出环境，`exec.ts` 的 `childEnvironment(config, extra)` 合并 | 本 review 修复（见下） |
| 选择器 | 只列能打开的文件 | `PICKER_EXTENSIONS` 与 `FORMAT_ROWS` 对齐，并有单测锁不变式 | 本 review 修复（见下） |
| 能力 DTO | 字段与契约一致 | `CatalogProviderView { id, envVariable, value?, source?, installed }`，`CatalogCapabilities { formats, providers }` | 一致 |

## 发现并已修复

1. **CLI 作业拿不到 provider 环境**：`exec.ts` 原先只给子进程最小白名单 + `GHIDRA_INSTALL_DIR` /
   `JAVA_HOME`，于是 `providers.json` 里配好的 JADX / Apktool / adb / WABT 在 `dsh-rea analyze`
   路径上不可用，只有 MCP 调用可用。改为 `providerEnvironment()` 统一解析、`ExecOptions.providerEnv`
   传入、`childEnvironment()` 合并（provider 值覆盖行默认值），`cli/analyze.ts` 与 `cli/catalog.ts` 同步。
   回归用例：`exec.test.ts > childEnvironment merges provider variables over the row defaults`。
2. **选择器与格式表漂移**：选择器曾列 `.msi`、`.pcap`（表里没有任何一行解释它们），而 asar 只写成
   `app.asar`，导致被筛出来的文件在能力栏找不到对应行。改为 `.jar` / `.hex` / `.js` / `.asar` 进入
   对应行，删掉无出处的两个扩展名，并加用例
   `formats.test.ts > only offers picker extensions the table documents` 锁住“选择器 ⊆ 表格”。

## 遗留取舍

- `jobs.json` 版本不符时按空历史处理而不是隔离：v1 之后若加字段仍兼容读取，只有结构升级时才需要
  迁移；不隔离避免把用户可手工修复的文件改名。若将来升到 v2，应在此处补迁移函数。
- 落盘失败被 `#persist()` 吞掉（`catch(() => undefined)`）：任务结果不能因为磁盘问题而失败，
  代价是磁盘满时静默丢历史。已在 `docs/testing.md` 记为「尽力而为」。
- `JAVA_HOME` 由文件/环境覆盖行默认的 `javaHome`：用户显式写 `providers.json` 就是想要那个 JDK，
  默认值只是兜底；文档已写明优先级。
- JADX 的 `remediation` 仍 pin 官方 0.8.0 资产的旧 sha256，而实际发布资产已被重传、摘要不同。
  REA 运行时只检查路径存在、不校验哈希，所以不影响可用性；这是上游文案问题，本仓库不复制
  该哈希，避免在文档里再传播过期值。
