# stage-14 独立评审 3：构建、CI、CLI 与文档

结论：**PASS WITH NITS**（评审后 NIT 已修，复审 PASS）。

评审对象：`main..stage-14` 的 10 个提交 + 工作树。只读 `package.json`、`scripts/build.mjs`、
`src/cli/verify.ts`、`.github/workflows/ci.yml`、`docs/*`；未运行 build/ci/pack。

## 阻断项

无。

## P1

无。

## P2（已修或登记）

1. **`verify` 新鲜度把测试文件当源码**（已修）：`newestMtime` 递归 `src` 时包含
   `*.test.ts`，测试改动会误报“lib 过期”。已跳过 `.test.ts`，并补
   `ignores newer test files when checking build freshness` 用例。
2. **构建失败恢复边界**（登记）：`lib -> .lib-backup` 成功后，若 `staging -> lib` 失败且
   反向 rename 也失败，`lib` 会短暂缺失；Windows 进程占用是主要触发条件。当前做法优先保留
   旧 `lib`（失败前不删除），但极端二次失败无法自动回滚，需人工从 `.lib-backup` 恢复。
3. **sourcemap 策略**（登记）：三份 `.map` 约 780 KB 仍随 `lib` 发布；`files` 未排除。
   待 owner 决定保留排障地图还是瘦身。
4. **文档计数漂移**（已修）：本轮新增 `web-tools` Teredo 用例与 `verify` 测试文件新鲜度用例，
   总例数从 294 变为 295；`docs/testing.md` §3/§5 与 `INTEGRATION-REPORT` §9 已同步。

## 已验证

- `build.mjs` 先解析包根，三趟输出 `.lib-staging/`，全部成功才 rename 交换；失败只删暂存，
  不覆盖现有 `lib`；构建后 `.lib-staging`/`.lib-backup` 不存在。
- `verify` 包根从 `import.meta.url` 向上找 `package.json`；在 `C:\` 下执行
  `node D:\dsh\plugins\dsh-rea\lib\cli.js verify --json` 返回 `ok:true`。
- `verify` 遍历 `manifest.files`、非通配 exports、locale en/zh 扁平键集、三个产物与源码
  新鲜度；缺 icon/lib 的 fixture 会 FAIL。
- `.github/workflows/ci.yml` 使用 `windows-latest`、Node 22、`npm ci`、`npm run ci`，
  与本地总闸门一致。
- `docs/CLI.md` 已补 `--help/--version`、`--json` 布尔语义、单 positional、catalog 60000 ms、
  verify 包根/新鲜度；`CONTRACT.md` §7/§8 已对齐 npm 安装与退出码。

## 实际命令

```text
npm test -- src/cli/verify.test.ts src/cli/args.test.ts src/cli/plan.test.ts
npm run build
npm run verify
cd C:\; node D:\dsh\plugins\dsh-rea\lib\cli.js verify --json
```
