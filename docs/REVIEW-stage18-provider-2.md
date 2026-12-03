# Stage-18 独立 review #2：界面与文案

**范围**：`src/client/components.ts`（`createCapabilityPanel` 与工具目录的挂载点）、`src/client/styles.ts`
（`.drea-caps*`）、`src/client/locale.ts` 及 `locale/en.json` / `locale/zh.json`、
`src/client/capability-panel.test.ts`、`src/client/locale.test.ts`。
要求：工具目录下新增一栏说明「能解析 / 不能解析的格式」，排版可读，中英一致。

## 核对结论

| 检查点 | 期望 | 实现 | 结论 |
|---|---|---|---|
| 位置 | 在工具列表下方，不打断工具分组 | `components.ts` 在列表容器尾部按 `catalog.capabilities === undefined` 决定是否渲染 | 一致 |
| 数据缺失 | 旧 Host 不返回 `capabilities` 时不能空白或报错 | 整块不渲染，目录其余部分照旧 | 一致，有用例 |
| 表结构 | 每行「名称 + 格式标签 + 一句说明 + 状态」 | 三列网格：`what` / `detail` / `side` | 一致 |
| 状态语义 | 内置 / 需 provider / 不支持 三种 | `data-support` + `.is-core` / `.is-provider` / `.is-unsupported` | 一致 |
| provider 就绪 | 已配置可用、已配置但文件缺失、未配置 三态 | `installed` → 可用；`value` 有但不存在 → 「已配置，文件缺失」；无值 → 「未配置」 | 一致 |
| 路径可见 | 用户要知道配置的是哪条路径 | 等宽字体、单行省略、`title` 悬浮全文 | 一致 |
| 窄屏 | <900px 不横向溢出 | 行退化为单列，provider 列表隐藏环境变量与路径两列 | 一致 |
| 视觉层级 | 与既有面板同一套 token | 只用 `--dsw-alias-*` 变量，唯一点缀色 `#10b981` 用于「可用」圆点 | 一致 |
| 文案完整性 | 13 行 × title/detail、7 provider、3 状态，中英齐全 | `locale.test.ts` 用例遍历 `FORMAT_ROWS` / `PROVIDER_IDS` / 三种状态 | 一致 |
| 语言纯度 | 英文界面不能出现中文按钮名 | 原 `foot` 写「press 重启连接」，已改为 `Restart connection` | 本 review 修复 |

## 发现并已修复

1. **英文文案混入中文按钮名**：`catalog.caps.foot` 的英文串引用了中文标签「重启连接」，而英文界面
   的同一按钮叫 `Restart connection`，等于让用户去找一个不存在的按钮。改为 `Restart connection`，
   并加用例 `locale.test.ts > keeps the English capability copy free of untranslated Chinese`，
   以正则拦住 `catalog.caps.*` 下任何 CJK 字符。
2. **`core` 容易被读成“能反编译”**：`native` 行标「内置支持」，但说明里明确「反编译需要 Ghidra / IDA /
   Hopper」。文案已把「读取与证据」和「反编译」分开，避免承诺过度；该取舍同时写进 review #1 的核对表。

## 遗留取舍

- 13 行 + 7 个 provider 全量展开，工具目录页会变长；没有再折叠成「展开更多」，因为这一栏的目的正是
  “一眼看清能不能解析”。若后续行数继续增加，再引入分组折叠。
- provider 值直接显示绝对路径：本机工作台、单用户场景可接受；若将来支持远程 Host，应改为只显示
  文件名 + 悬浮全文。
- `installed` 只看路径存在，不探测版本：与 REA 的 readiness 判定保持一致，避免两套结论；版本问题由
  `rea doctor` 负责说明。
