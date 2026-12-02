# 快照与回滚

## 源码

本仓库是 git 仓库；每个阶段完成后提交并打 tag：`stage-0` … `stage-6`。

```bash
git tag -l                 # 查看快照
git checkout stage-3       # 回到某阶段
npm install && npm run ci  # 恢复构建与测试
```

回滚前先 `git status` 确认工作区，必要时 `git stash` 保留未提交改动。

## 运行态（DSH 插件）

| 操作 | 方式 |
|---|---|
| 卸载插件 | DSH 插件页 → 卸载（MCP 行随 bundle 移除） |
| 恢复 profile | 从 `D:\dsh\scripts\backups\` 的 profile 备份整目录恢复 |
| 只停 REA | 插件页停用 bundle，或把 patch 里 `rea-mcp` 行 `disabled: true` |

## 引擎与运行时

`D:\rea-engines` 是独立目录：删掉即回到"无引擎"状态；MCP 行与 `/rea/api/*` 会报告未就绪，
不会影响 DSH 启动。

## 验证

- 源码：`npm run ci`（typecheck / test / build / verify）。
- 安装态：插件页确认 bundle 与 `rea-mcp` 行状态；工作台状态卡应显示 MCP 已连接。
- 冒烟：`node bin/dsh-rea.mjs doctor` 与 `GET /rea/api/status`。
