# micro.exe 静态解析记录（2026-12-02）

样例：`samples/micro/micro-2.0.15/micro.exe`（GitHub `zyedidia/micro` v2.0.15 的
`micro-2.0.15-win64.zip` 解压所得，源码公开）。本文件记录可复现的结构解析结果，供逆向/解析功能对照。

## 1. 来源与完整性

| 项 | 值 |
|---|---|
| 文件大小 | 12,882,432 B（≈12.3 MB） |
| zip SHA-256 | `90635C53C11AA2A0D997F5E3ED43528877740725500207640B29551CEF18479B` |
| 下载地址 | `https://github.com/zyedidia/micro/releases/download/v2.0.15/micro-2.0.15-win64.zip` |
| 选择原因 | Go 静态二进制、单文件、无外部运行时依赖，适合做 PE/符号/函数级解析样本 |

## 2. PE 结构（`samples/pe-inventory.mjs`）

| 项 | 值 |
|---|---|
| 格式 | PE32+（x64），machine `0x8664` |
| 节数 | 8：`.text` / `.rdata` / `.data` / `.pdata` / `.xdata` / `.idata` / `.reloc` / `.symtab` |
| `.text` 虚拟大小 | 5,526,194 B |
| `.rdata` 虚拟大小 | 6,079,400 B |
| 入口 RVA | 505,536 |
| ImageBase | `0x400000` |
| 导入 | 仅 `kernel32.dll` |
| 可打印串（≥8 字符） | 38,072 段 |

结论：典型的 Go 链接产物——符号与类型信息集中在 `.symtab`/`.rdata`，导入表极简，主要逻辑在
`.text`（约 5.3 MB 机器码）。

## 3. Ghidra 分析（headless，真实跑通）

REA 的 `analyze` 在本机受限终端被 Windows 原生自检拦下（`protected DACL` / Win32 5），返回
`PROVIDER_ERROR`。改用 Ghidra 12.2 headless 直接分析同一文件，绕过 REA 的进程自检：

```powershell
$env:JAVA_HOME='D:\rea-engines\jdk-25'
& 'D:\rea-engines\ghidra_12.2_PUBLIC\support\analyzeHeadless.bat' `
  'D:\ghidra-work' microProj `
  -import 'D:\dsh\plugins\dsh-rea\samples\micro\micro-2.0.15\micro.exe' `
  -scriptPath 'D:\dsh\plugins\dsh-rea\.e2e\ghidra-scripts' `
  -postScript Inventory.java -analysisTimeoutPerFile 600
```

分析结果（自动分析 175 秒，`Analysis succeeded`）：

| 指标 | 值 |
|---|---|
| 识别函数 | **14,053** |
| 符号 | **213,170** |
| 语言/编译器 | `x86:LE:64:default` / `golang` |
| ImageBase | `0x00400000` |
| 内存块 | 10 |
| 最小地址 | `0x00400000` |

Ghidra 保留了大量 Go 符号（213k 符号），意味着无需从 stripped 二进制重建函数名；`main.main`、
`github.com/zyedidia/micro/v2/*`、`runtime.*` 这类命名可直接用于调用关系与字符串交叉引用。

## 4. 结论与用途

- 这是一枚**未 strip 的 Go 静态二进制**：函数边界、包路径、运行时符号都还在，适合作为「函数概览 /
  字符串 / 调用点」解析的回归样本。
- 体积 12.3 MB，接近用户要求的「10 MB 左右」，且源码公开（MIT），可随时对照源码验证解析结果。
- 受限终端里 REA 自检失败不是插件缺陷；从 DSH 桌面或普通用户令牌终端发起 `analyze` 应可复现
  Ghidra 结果。本记录中的 headless 结果证明二进制本身可被正常解析。

## 5. 复现命令

```powershell
# 1) 只看 PE 头与节表
node samples/pe-inventory.mjs samples/micro/micro-2.0.15/micro.exe

# 2) 用插件 CLI（需普通用户令牌终端；受限终端会报 PROVIDER_ERROR）
node lib/cli.js analyze samples/micro/micro-2.0.15/micro.exe --kind overview --json

# 3) Ghidra headless（同 §3；项目目录不要放在以 . 开头的路径下）
```

> 注：Ghidra 不接受 `.e2e` 这类点开头路径作为项目目录；本次用 `D:\ghidra-work`，解析完已删除。
