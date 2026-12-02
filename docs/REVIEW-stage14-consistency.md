# stage-14 一致性核验（第四轮）

结论：**PASS**。报告声明与代码/测试/文档一致；发现 2 处漂移，均已修正后复审通过。

核验对象：`main..stage-14`（评审时 12 个本地提交）+ 工作树。只读检查，另用
`git log`、`git status`、`npm test`、脚本比对错误码与文档计数。

## 核验矩阵

| 声明 | 证据 | 结果 |
|---|---|---|
| 分支 `stage-14`，相对 `main` 12 个提交，未 push | `git log --oneline main..HEAD` 12 行；`git status` 无未提交源码 | 一致 |
| `npm run ci` 42 文件 / 295 例 + build + verify | `npm run ci` 末次 42/295；verify 38 项 ok | 一致 |
| `ERROR_CODES` 每个值在 `docs/ERRORS.md` 有出口 | 脚本提取 20 个码，ERRORS 缺 0、多 0（`ENOENT`/`ERROR_CODES` 为说明性词，不计） | 一致 |
| `catalog --timeout` 默认 60000 | `main.ts:237`、`catalog.ts` 与 `CLI.md:103` 一致 | 一致 |
| `analyze --timeout` 默认 330000 | `CLI.md:88`、`CONTRACT.md` §7、`config` 默认一致 | 一致 |
| `ENGINE_MISSING` 可达 | `routes.ts` 显式 ghidra 分支 + `routes.test` 503 + `analyze.test` exit 3 | 一致 |
| `verify` 包根/新鲜度/locale/files | `verify.ts` 实现 + 6 例 fixture；跨 cwd 实测 | 一致 |
| 文档计数 42/295 | `testing.md:48,119`、`INTEGRATION-REPORT:21,191` | 一致 |
| CLI 表含 `--help/--version`、`--json` 布尔 | `CLI.md` §1/§2/§3；`args.test` 布尔不吞目标 | 一致 |
| 构建 staging 后无残留 | `npm run build` 后 `.lib-staging`/`.lib-backup` 均 False | 一致 |

## 已修正的漂移

1. **提交计数**：`docs/INTEGRATION-REPORT.md` §6 原列 9 个提交，实际评审前为 10 个、评审修复后
   12 个；已补 abort/Teredo/freshness 三条并注明“以 `git log` 为准”。
2. **测试计数**：评审新增 `verify` 测试用例后总数为 295，原文档 294；`testing.md` 与
   `INTEGRATION-REPORT` 已同步，`verify.test.ts` 由 5 例改为 6 例。

## 未漂移但需 owner 决策

`ARCH-08`（CLI→host 下沉）、`ARCH-09`（sourcemap）、`ERROR-14`（folder-picker env）、
`BUILD-14`（配置错误码细分）、`Content-Type` 缺省、`verify --root`、远端文档范围。
这些在 `INTEGRATION-REPORT.md` §8 已列，不阻塞本轮 PASS。
