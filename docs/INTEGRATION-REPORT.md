# 整合对齐报告（v9 / stage-14）

日期：2026-12-03。范围：`D:\dsh\plugins\dsh-rea`（包名 `dsh-rea-studio@0.1.0`）。
基线：`main@a51e7a7`，`npm run ci` 全绿（41 文件 / 279 例 + build + verify）。
本阶段分支：`stage-14`（本地创建，未推送）。

## 1. 结论摘要

四路只读审核（算法/复杂度、架构/远端维护、内存/参数/异常、构建/CI/CLI）加上主 Agent 的
安全复核，共产出 **1 个 P0、20 个 P1（含跨维度升级项）、45 个 P2**。P0 是审核报告未覆盖的新发现：
`rea_web_fetch` 只拦 `[::1]`/`127.*`，未拦 IPv4-mapped IPv6 等私网形式，本地 HTTP 服务可被
Host 的 fetch 直接读取。

本阶段按“不破坏现有运行”的原则处理：

- **已修复并验证**：P0（SSRF 绕过）、16 个 P1（含文档/构建/CLI/错误出口/内存/性能）；
- **登记不实施**：4 个 P1 与涉及持久化格式、请求体流式契约、大文件拆分的 P2；
- **需 owner 确认**：远端文档范围、sourcemap 发布、未知 CLI 异常退出码、`Content-Type`
  缺省口径、`--root` 参数。

`npm run ci` 在本阶段修改后全绿：**42 文件 / 295 例 + build + verify**。未改动 profile、
`cordis.patch.yml` insert 语义、`CONTRACT_VERSION=8`、既有 `ERROR_CODES` 值、HTTP 路由前缀与
MCP `serverName`。

## 2. P0：SSRF 私网绕过（SEC-01）

**位置**：`src/host/web-tools.ts` 的 `checkPublicUrl`，被 `rea_web_fetch` 使用。

**现状**：只匹配 `localhost`、`[::1]`、`127.*`、`10.*`、`192.168.*`、`169.254.*`、
`172.16-31.*`、`0.0.0.0`。以下形式全部放行：

- `http://[::ffff:127.0.0.1]:PORT/`（URL 会归一化为 `[::ffff:7f00:1]`）
- `http://[::]/`、`http://[fc00::1]/`、`http://[fe80::1]/`、`http://[ff02::1]/`
- `http://100.64.0.1/`（CGNAT）、`http://192.0.2.1/`、`http://198.18.0.1/`
- 解析到私网地址的公网域名（DNS 记录层绕过）

**实测证据**（本机 Node 22）：

```text
启动 127.0.0.1 本地 HTTP 服务，返回 "SECRET"
fetch('http://[::ffff:127.0.0.1]:<port>/') -> 200 SECRET
checkPublicUrl 对该 URL 返回 null（放行）
```

**影响**：`rea_web_fetch` 运行在 Host 进程，能读取 loopback 上的 DSH Host、本机管理面、
云元数据地址（`169.254.169.254` 的 IPv6-mapped 形式）等。属于 SSRF（Server-Side Request
Forgery，服务端请求伪造），可通过 Agent 工具被外部内容诱导触发。

**修法**（已落地）：

1. 重写 `checkPublicUrl`：统一 IPv4/IPv6 字面量解析，覆盖 IPv4-mapped、IPv4-compatible、
   `::`/`::1`、`fc00::/7`、`fe80::/10`、`ff00::/8`、NAT64 `64:ff9b::/96`、`2001:db8::/32`、
   `2002::/16`、CGNAT、文档段、组播/保留段。
2. 新增 `checkPublicDestination`：对域名做 `dns.lookup({all:true})`，任一地址为私网即拒绝；
   字面量直接复用同步检查。
3. `fetchTool` 在**首次请求前**和**每次重定向前**都调用异步检查；重定向目标同样拦截。
4. DNS 解析失败按拒绝处理，避免“解析不了但 fetch 可能走代理”的不确定路径。

**验证**：`web-tools.test.ts` 新增 8 个私网字面量、IPv4-mapped 拒绝、fetch 工具“先拦截后请求”
用例；原 13 例全部通过。残余风险：DNS 检查与 connect 之间仍有 TOCTOU（Time-of-Check to
Time-of-Use，检查与使用时间差），彻底消除需要自定义 `undici` dispatcher 固定解析地址；
本轮在文档中声明该边界，不引入新依赖。

## 3. P1 清单与处置

| ID | 维度 | 问题 | 处置 | 验证 |
|---|---|---|---|---|
| SEC-01 | 安全 | 见 §2 | 已修 | 单测 + 本地实测 |
| ALGO-01 | 算法 | 组件每次 delta 重建 groups/records/trajectory，逐行重解析 Markdown | 已修：`useMemo` 派生、`React.memo(TurnRow)`、轨迹仅轨迹页构建、Markdown 400 条 LRU 缓存 | `trajectory.test` 纯度断言、`components.test`/`render.test` 全绿 |
| ARCH-01 | 架构/远端 | `docs/*` 被 `.gitignore` 排除，远端只有 CLI/testing 文档 | 已修：放行 CONTRACT/ARCHITECTURE/HANDOFF/COMPAT/ERRORS/INTEGRATION/AUDIT；`CONTRACT.md` 进 npm `files` | `git status` 可见、`verify` 检查文档存在 |
| ARCH-02/BUILD-03 | 文档 | `catalog --timeout` 文档 330000，实现 60000 | 已修文档为 60000，并注明任务超时仍 330000 | `catalog.test` 2 例全绿 |
| ARCH-03 | 持久化 | 损坏 `state.json` 被空态覆盖 | 已修：覆盖前复制 `state.json.corrupt-<ts>.json` | `history.test` 断言副本内容 |
| ARCH-04 | 远端 | 无 GitHub Actions | 已加 `.github/workflows/ci.yml`（Windows + Node 22 + `npm ci` + `npm run ci`） | workflow 文件 + 本地同命令 |
| ARCH-05 | 发布 | 无 CHANGELOG | 已加 `CHANGELOG.md`，并纳入 `verify` 必需文档 | `verify` 通过 |
| ARCH-14/ERROR-03 | CLI | 顶层 catch 一律 exit 2，stat/probe 在 try 外 | 已修：`exitCodeForError` 按码映射 2/3/4/5；stat 仅 ENOENT→4，其余 INTERNAL→5；probe 失败→3 | `main.test` 4 例、`analyze.test` 8 例 |
| BUILD-01 | 构建 | `verify` 用 `process.cwd()` 作包根 | 已修：`packageRoot()` 从 `import.meta.url` 向上找 `package.json`；实测 `C:\` 下通过 | `main.test` + 手工跨 cwd |
| BUILD-02 | 构建 | `lib` 缺失时假阳性，无新鲜度检查 | 已修：CLI 始终 `requireBuild=true`；比较 `src` 最新 mtime 与三个产物，产物旧则 FAIL | `verify.test` 过期用例 |
| BUILD-04/06/07 | 构建 | 三趟直写 `lib`，失败留半成品；路径相对 cwd | 已重写 `scripts/build.mjs`：包根锚定、`.lib-staging/` 构建、成功后原子换 `lib/`、失败清理暂存 | `npm run build` + 检查无 `.lib-staging`/`.lib-backup` |
| BUILD-05 | 文档 | `testing.md` 计数/明细漏列 | 已同步为 42 文件 / 295 例，补 CLI/Client/Host 全清单 | 文档与实测一致 |
| ERROR-01 | 错误出口 | `ENGINE_MISSING` 不可达但契约称可达 | 已修：仅显式 `provider=ghidra` 且 `ghidraPresent=false` 时抛 503；CLI 同路径 exit 3 | `routes.test` 503、`analyze.test` exit 3 |
| ERROR-02/ALGO-11 | 内存 | 导入 base64 先拷贝再校验，峰值 3–4 份 | 已修：原始长度预检、仅含空白才 `replace`、解码后再校验字节上限；尾点/设备名清洗 | `imports.test` 5 例（超限、尾点、CON） |
| ERROR-04 | 载体 | catch 未摘 close 监听、一律 400 | 已修：`finally` 摘监听；复用 `statusForError` 查表；413 先写后 drain | 载体集成 6 例全绿 |
| ERROR-05 | 持久化 | persist 失败残留 tmp | 已修：`finally` 删除未 rename 的 tmp | 代码审查 + 现有原子写用例 |
| ERROR-08/ALGO-06 | 流式 | 断连不 `generator.return()`；SSE `shift` O(F²) | 已修：`finally await frames.return(undefined)`；队列改头指针 | `http.integration` 6 例、`routes.test` 26 例 |
| ERROR-14 | 权限 | folder-picker 回退全量 env | 未修，登记 P2（需 owner 确认是否收敛白名单） | — |
| BUILD-14 | CLI | 缺 selector 被兜底 5、坏 config 被兜底 2 | 已修主映射；`analyze` 参数错误仍 2、配置读取失败 2，待 owner 确认是否单列 | `main.test`/`analyze.test` |
| ARCH-08 | 架构 | CLI 反向依赖 host 模块，架构文档写 adapter | 文档先如实记录；代码下沉登记 P1 后续 | `ARCHITECTURE.md` |
| ARCH-09/BUILD-08 | 发布 | sourcemap 随包（约 780 KB） | 保留现状，登记待 owner 决策 | — |

统计口径：上表 20 个 P1（含跨维度升级），已修 16 个（含文档/构建/错误出口），登记 4 个
（ERROR-14、ARCH-08 代码下沉、ARCH-09、BUILD-14 配置错误码细分）。

## 4. P2 登记（不改变行为）

| ID | 摘要 | 本轮 |
|---|---|---|
| ALGO-02 | `state.json` 全量重写 | 不改，登记防抖/增量方向 |
| ALGO-03 | 搜索无索引 | 不改，规模有界 |
| ALGO-04 | agent 统计扫全量 session log | 不改，依赖 Harness 日志保留 |
| ALGO-05 | `byCall` 无界 | 已修：随 50 条 trace 淘汰同步删除 |
| ALGO-07 | `\uXXXX` 代理对跨 chunk | 登记，补用例待后续 |
| ALGO-08 | stdout 跨 chunk UTF-8 | 已修：`TextDecoder({stream:true})` + settle flush |
| ALGO-09 | 回合内两次 `history.read` | 未修，登记 |
| ALGO-10/ARCH-13 | 目录全量 readdir 后截 300 | 不改，有 `truncated` |
| ALGO-12 | 请求体 `Buffer.concat` 一次拷贝 | 不改，1 MiB 上界 |
| ALGO-13 | `runningCount` 全表扫描 | 不改，N≤28 |
| ALGO-14 | Markdown 行级正则 | 不改，已加缓存 |
| ARCH-06 | `components.ts` 3030 行 | 不改，拆分方案见报告 |
| ARCH-07 | 终态三套口径 | 未修，登记统一 `isTerminal` |
| ARCH-10 | 死代码/闲置导出 | 未修，待确认 `clearHistory` 去留 |
| ARCH-11 | 运行摘要两处拼接 | 未修，登记 `runStatsLine` |
| ARCH-12 | `plan` 硬编码 `rea` | 已修：跟随 `config.mcpServerName` |
| ARCH-15 | 多份文档漂移 | 已修 CONTRACT/CLI/testing/ARCHITECTURE 主要项 |
| ARCH-16 | 包名/仓库名并存 | 文档已说明，元数据待 owner |
| BUILD-09 | locale 键不同构 | 已修：`verify` 扁平键集双向比对 |
| BUILD-10 | `files`/exports 不遍历 | 已修：`files` 条目 stat、非通配 exports 存在性 |
| BUILD-11 | CONTRACT 漏 `doctor/plan --config` | 已修文档 |
| BUILD-12 | 未记 `--help/--version` | 已修 CLI.md |
| BUILD-13 | 人读输出走 stdout | 未改，待 owner 确认通道 |
| ERROR-06 | 目标设备名/尾点/控制字符 | 部分：导入文件名已修；目标路径校验未改 |
| ERROR-07 | workspace 键未清洗 | 未改，登记 |
| ERROR-09 | `rea_web_search` 无 body 上限 | 未改，登记 |
| ERROR-10 | MCP pending 不拒绝 | 未改，登记 |
| ERROR-11 | `anySignal` 监听不移除 | 未改，登记 |
| ERROR-12 | 组件卸载不 abort | 未改，登记 |
| ERROR-13 | 缺省 Content-Type 放行 | 未改，待 owner |
| ERROR-15 | 错误 message 可能带路径 | 未改，文档声明边界 |
| ARCH-09 | sourcemap 发布 | 未改，待 owner |

## 5. 运行时影响评估

| 变更 | 影响面 | 兼容性 |
|---|---|---|
| SSRF 检查加 DNS 解析 | 每次 `rea_web_fetch` 多一次 DNS 查询（毫秒级）；私网/解析失败直接返回错误 | 公网 URL 行为不变；失败从“fetch 报错”变为工具 JSON error，Agent 可读 |
| `ENGINE_MISSING` | 仅显式 `provider=ghidra` 且未配置时 503 | 默认 provider、已配置 Ghidra 不变 |
| CLI 退出码 | 异常路径从 2 变为 3/4/5 | 成功路径、参数用法 2 不变；脚本需按文档码表判断 |
| `verify` 严格化 | 未构建/产物过期/locale 不同构会 FAIL | 发布流程必须先 `npm run build`；CI 原本已 build |
| 构建 staging | 构建期间 `lib` 保持旧版本，成功后整体替换 | 运行中的插件不感知；失败保留旧 `lib` |
| 导入预检 | 超限更早 413，文件名尾点/设备名归一 | 合法文件字节不变；返回路径与磁盘一致 |
| `state.json` 隔离副本 | 损坏时多一个 `.corrupt-*.json` | 正常读写、DTO 不变；仅异常路径多文件 |
| 轨迹/React memo | 渲染结果不变，缓存上限 400 条 | 切页/长会话不重解析；缓存只存 block 结构 |
| SSE/Decoder | 帧序不变；多字节输出不再出现边界乱码 | 协议不变 |

DeepSeek Harness：本轮只改 `dsh-rea` 插件内部；未改 `profile`、`cordis.patch.yml` insert 行、
Host 路由前缀、MCP `serverName`、`CONTRACT_VERSION`。Harness 侧看到的 DTO/SSE 字段不变，
`ENGINE_MISSING` 是契约已声明的码，新增触发点不改变成功路径。回滚只需 `git revert` 本阶段提交
并重跑 `npm run ci`。

## 6. 实施顺序与提交计划（一次提交一个意图）

1. `fix(security): block private IPv6 and DNS answers in rea_web_fetch`（SEC-01 + 测试）
2. `fix(host): expose ENGINE_MISSING for explicit Ghidra`（ERROR-01 + 测试）
3. `fix(host): preserve corrupt state and clean failed temp files`（ARCH-03/ERROR-05 + 测试）
4. `fix(host): harden imports, SSE queue and carrier error egress`（ERROR-02/04/08/ALGO-06/08/11）
5. `fix(cli): map exit codes and anchor verify to the package root`（ERROR-03/BUILD-01/02/09/10/14）
6. `build: stage and atomically swap lib`（BUILD-04/06/07）
7. `perf(client): memoize derived transcript and cache Markdown`（ALGO-01）
8. `docs: publish contract, errors, integration report and CLI alignment`（ARCH-01/02/05/12/15、BUILD-03/05/11/12、ERRORS）
9. `ci: add Windows workflow`（ARCH-04）
10. `fix(host): abort the run when the SSE consumer detaches`（ERROR-08 补充）
11. `fix(security): block Teredo tunnels in rea_web_fetch`（R1 评审补强）
12. `fix(cli): ignore test files in bundle freshness`（R3 评审修正）
13. `docs: record stage-14 three-pass review and sync counts`
14. `docs: keep stage-14 review records in the repository`

实际提交列表以 `git log --oneline main..HEAD` 为准；每个提交只含一个意图，均未 push。

每个提交前跑 `npm run ci`；不 push。最终 push 需 owner 明确同意；阶段完成后下一阶段从
`stage-14` 之后新建 `stage-15` 分支，不直接在 `main` 继续。

## 7. 回滚

- 代码：`git revert <stage-14 提交>`；`lib/` 由 `npm run build` 重建，旧产物在
  `.lib-backup/` 只在构建瞬间存在，构建成功后已清理。
- 数据：损坏副本 `state.json.corrupt-*.json` 可手工恢复；导入文件按返回路径定位。
- 配置：未改 profile/cordis patch，无需回滚插件注册。
- 若 `ENGINE_MISSING` 影响既有脚本：把请求改为不传 `provider`，或配置 `ghidraHome`；
  不需要改契约。

## 8. 待 owner 确认

1. **远端文档范围**：本轮放行 CONTRACT/ARCHITECTURE/HANDOFF/COMPAT/ERRORS/INTEGRATION/AUDIT；
   是否连 `SPEC-v8.1`/`REVIEW-v*`/`WORKBENCH-*` 一并入库？
2. **sourcemap**：保留（便于排障，包大约 1.2 MB）还是 `files` 排除 `*.map`？
3. **CLI 未知异常**：本轮统一 5；是否需要把配置读取失败单列退出码？
4. **Content-Type 缺省**：本地无 header 调用按 JSON 放行，还是 400 拒绝？
5. **`verify --root`**：是否需要显式参数供 CI 校验打包目录？
6. **folder-picker 回退 env**：是否收敛到 `exec.ts` 白名单？
7. **接口契约/CLI 冻结**：本报告 §3 的 CLI 表与 `docs/CLI.md` 是否作为下一阶段冻结口径？

## 9. 验收证据

- `npm run ci`：42 文件 / 295 例通过 + build + verify（2026-12-03）。
- `npm run build` 后 `.lib-staging`/`.lib-backup` 均不存在；`npm run verify` 38 项全 ok。
- `cd C:\; node D:\dsh\plugins\dsh-rea\lib\cli.js verify --json` 返回 `{"ok":true,...}`。
- `checkPublicUrl('http://[::ffff:127.0.0.1]:3000/')` 返回私网错误；fetch 工具在请求前返回
  `{"error":"loopback and private-network URLs are not allowed"}`。
- 本地 127.0.0.1 服务实测 `fetch` 原可返回 200 SECRET，修复后该 URL 在工具层被拒绝。

## 10. stage-15 后续（CLI 下沉与冻结）

- `docs/AUDIT-*` 与 `AUDIT-STANDARD.md` 仅保留在本机工作目录，不进 git、不进远端；
  `stage-14` 的 15 个提交经历史重写清除这些路径后已推送，远端 `origin/stage-14` 校验无
  `docs/AUDIT` 文件。
- 新增 `src/host/analysis.ts`：`prepareJob` 统一 target → selector → runtime → 显式引擎检查，
  `POST /rea/api/jobs` 与 `dsh-rea analyze` 共用；CLI 只负责退出码与文本。
- CLI 冻结口径见 `docs/CLI.md` §9：入口、`--json` 布尔、退出码 0–5、`verify` 包根、
  `Content-Type` 缺省放行、配置优先级；不新增 `--root`。
- 验证：43 文件 / 305 例通过 + build + verify 38 项 ok；缺目标实测退出 4。
- `stage-15` 两个本地提交：`refactor(cli): share analysis preparation with the host`、
  `docs: freeze the CLI contract and describe the shared analysis path`；未 push。
