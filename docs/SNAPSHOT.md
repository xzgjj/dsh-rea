# 快照与恢复

稳定阶段必须留快照，防止后续 agent 改坏无法回退。

## 当前快照（2026-12-02 14:35）

- 目录：`D:\dsh\scripts\backups\dsh-rea-20261202-1435`（含源码、lib、node_modules、历史 bundle、RESTORE.md）
- git tag：`snapshot-20261202-1435`
- git branch：`snapshot/2026-12-02`
- 对应提交：`d7d8d70`
- 已验证：在快照目录内 `npm run ci` 通过（28 文件 / 140 测试）

## 恢复

优先按快照目录里的 `RESTORE.md` 操作。最短路径：

1. DSH 插件管理停用 `dsh-rea`；
2. 当前目录改名备份；
3. 快照目录整体复制为 `D:\dsh\plugins\dsh-rea`；
4. `npm run ci`；
5. 启动 DSH → 启用插件 → 刷新页面一次。

## 后续约定

- 每个阶段（stage-N）完成后：`git tag stage-N`，并在 `D:\dsh\scripts\backups\` 建同名快照。
- 快照目录不纳入本仓库；本文件只登记路径与版本。
