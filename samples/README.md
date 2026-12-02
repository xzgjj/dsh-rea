# 示例二进制

这里存放用于手工验证 `dsh-rea analyze` 的公开开源程序。二进制不进 git（见
`.gitignore`），只保留本说明，避免仓库被 10 MB 级文件拖大。

## micro 2.0.15（GitHub Release）

- 来源：<https://github.com/zyedidia/micro/releases/tag/v2.0.15>
- 资产：`micro-2.0.15-win64.zip`，解压后 `micro.exe` 12,882,432 字节
- zip SHA-256：`90635C53C11AA2A0D997F5E3ED43528877740725500207640B29551CEF18479B`
- 本机路径：`samples/micro/micro-2.0.15/micro.exe`
- 为什么选它：Go 编写、源码公开（MIT），符号与字符串丰富，适合验证概览 /
  函数档案 / 反编译三类操作，且体积与常见的 10 MB 级样本一致。
- 结构解析结果见 [`micro-report.md`](micro-report.md)：PE32+ x64，`x86:LE:64:default` / `golang`，
  Ghidra 识别 14,053 个函数、213,170 个符号（受限终端的 REA 自检会失败，headless 可直接跑通）。

重新获取：

```powershell
iwr 'https://github.com/zyedidia/micro/releases/download/v2.0.15/micro-2.0.15-win64.zip' `
  -OutFile 'samples/micro-2.0.15-win64.zip'
Expand-Archive -LiteralPath 'samples/micro-2.0.15-win64.zip' -DestinationPath 'samples/micro' -Force
node lib/cli.js analyze "$PWD\samples\micro\micro-2.0.15\micro.exe" --kind analyze
```

## 解析报告

| 文件 | 内容 |
|---|---|
| `samples/micro-report.md` | PE 头/节表、Ghidra 函数与符号统计、REA 受阻说明与复现命令 |
| `samples/pe-inventory.mjs` | 纯 Node 的 PE 头/节表/导入/可打印串盘点脚本 |
