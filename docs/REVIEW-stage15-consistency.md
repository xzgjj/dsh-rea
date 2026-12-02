# stage-15 一致性核验

结论：**PASS**。代码、测试、CLI 冻结口径与文档一致；审核笔记未进入版本控制或远端。

核验依据：`stage-15` 相对 `stage-14` 的 2 个提交、`npm run ci`、`npm test`、`git ls-files`、
`node bin/dsh-rea.mjs` 实测。`stage-14` 同时存在同名分支与 tag，命令中以
`refs/heads/stage-14` / `refs/tags/stage-14` 区分。

## 矩阵

| 声明 | 证据 | 结果 |
|---|---|---|
| 分析校验已下沉到 `host/analysis.ts` | 路由与 CLI 均调用 `prepareJob`；CLI 无 `validateTargetInput`/`runReaJob` | 一致 |
| 路由行为未变 | `routes.test.ts` 26 例通过；目标 404/400、运行时 503、引擎 503 均保持 | 一致 |
| CLI 退出码未变 | `analyze.test.ts` 8 例；缺目标实测 4 | 一致 |
| 测试计数 43/305 | `npm test` 输出 43 文件 / 305 例；`testing.md` 同值 | 一致 |
| CLI 冻结表 | `docs/CLI.md` §9 与 `main.ts`/`verify.ts` 实现一致 | 一致 |
| 审核笔记不上传 | `git ls-files docs/AUDIT-*` 为空；远端 `origin/stage-14` 无 `docs/AUDIT` | 一致 |
| 架构依赖列 | `ARCHITECTURE.md` 写 `analysis/config/runtime`，与 CLI import 一致 | 一致 |
| 文档入口 | `README*.md` 树含 `host/analysis.ts` | 一致 |

## 漂移与处置

1. **`stage-14` 分支/tag 同名**：`git` 会提示 ambiguous；不影响已推送内容。后续命令使用
   全限定 ref；不为消除歧义重命名已推送 tag（会改变远端历史引用）。
2. **历史 `INTEGRATION-REPORT` 计数**：仍是 stage-14 的 42/295；作为阶段证据保留，
   stage-15 口径由 `testing.md` 与本轮报告承担。
3. **`docs/AUDIT-*` 本地文件**：仍在工作目录，已被 `.gitignore` 排除；`filter-branch` 已从
   stage-14 全部提交清除，远端校验为空。

## 结论

PASS；无未提交源码，仅待提交本轮三份 Review 与一致性报告。
