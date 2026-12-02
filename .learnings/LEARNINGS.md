# dsh-rea 学习记录

## LRN-20261202-001 桌面 profile 的 mcp-client Loader 行全部被禁用

- 现象：`plugin_manager list_plugins` 显示 `include:rea-mcp`（以及用户自己的 stock-scanner / blender 等）都是
  `enabled:false, fiberPhase:null`；`set_plugin enabled=true` 返回 `overridden`，但 profile patch 里没有任何
  `disabled` 字样，也没有其它 bundle 写入禁用。
- 结论：存在更高优先级层（桌面宿主/启动层）覆盖了这些行；行方案在 desktop 不可用。
- 做法：插件在 Host 半内部用 `ctx.plugin()` 挂载 profile 里的 `@deepseek-ai/dsh-mcp-client`（`src/host/mcp-mount.ts`），
  工具仍以 `mcp__rea__*` 注册；确认 `/rea/api/status` 返回 `connected:true, toolCount:5`。
- 注意：如果哪天桌面行恢复启用，挂载前会检测 `mcpManager.list()` 里是否已有同名 server，避免重复注册。

## LRN-20261202-002 桌面宿主没有设置 DSH_PROFILE_DIR

- 现象：`resolveClientPath` 依赖 `DSH_PROFILE_DIR` 时得到空，挂载报 “MCP client not found (no profile directory)”。
- 做法：按顺序探测 `DSH_PROFILE_DIR` → `DSH_HOME`+`DSH_PROFILE` → 进程参数里形如 `.../profiles/<name>` 且含
  `cordis.patch.yml` 的目录。

## LRN-20261202-003 `rea doctor` 环境不健康时退出码是 1

- 现象：doctor 返回完整 JSON（`healthy:false`）但 exit 1；按普通进程失败处理会误报 PROVIDER_ERROR。
- 做法：`kind === 'doctor'` 时接受 exit 1 并解析 stdout；其它命令仍按非零失败。回归测试：
  `test/fixtures/fake-rea-doctor.mjs` + `test/exec.integration.test.ts`。

## LRN-20261202-004 Ghidra 冷启动很慢

- 实测：`rea decompile C:\Windows\System32\notepad.exe 0x140001000 --provider ghidra` 在本机约 173s。
- 做法：默认 `jobTimeoutMs=330000`、MCP `toolCallTimeoutMs=600000`；文档标注首次原生分析可能数分钟。

## LRN-20261202-005 插件 Host 半必须声明 inject

- 现象：安装后激活失败 `cannot get property "webServer" without inject`。
- 做法：`export const inject = ['webServer']`；`mcpManager`/`tools` 这类可选服务用 `ctx.get(name)` 读取，
  避免让插件因可选服务缺失而无法激活。

## LRN-20261202-006 客户端插件要整页刷新才注册

- 现象：安装/启用后当前页面「插件」页没有新标签；`Slots.listSubTree plugins.tab` 只有 discover。
- 原因：`dsh.client` 模块在页面加载时进入 boot graph，已打开的页面不会自动加载新客户端模块
  （除非有 dev:web 监听 + HMR 重建）。
- 做法：告诉用户刷新页面；客户端注册逻辑用 `src/client/entry.test.ts` 与 `src/client/render.test.ts` 覆盖。

## LRN-20261202-007 locale 服务只认扁平键

- 现象：标签/页面文案显示成 `tab.label`、`status.title` 等 key。
- 原因：`LocaleRuntime.lookup` 直接 `dict[key]`，嵌套对象查不到；`locale/*.json` 的嵌套结构只用于
  Plugin Manager 的 meta。
- 做法：`src/client/locale.ts` 用 `flattenDict` 生成扁平词典再 `register`；测试断言
  `EN_FLAT['tab.label']` 等。

## LRN-20261202-008 左栏入口 = sidebar.panellist + main

- 参照 `dsh-media-desk`：`ctx.slots.inject('main', () => register({name:'main', key:PANEL_ID}, Page))`
  + `ctx.slots.inject('sidebar.panellist', () => register({name:'sidebar.panellist', id:PANEL_ID, order, label}, Icon))`。
- 之前误用 `plugins.tab`，只会出现在「插件」页标签行，不会进左栏；用户要的是左栏入口。
- 图标组件接收 `{ size }`，用 SVG 绘制。

## LRN-20261202-009 桌面 App 重启会换 Web 端口

- 桌面重启后 GUI URL 从 63790 变为 59736 之类；验证时先看运行时给的 URL，不要假定端口。

## LRN-20261202-010 /rea/api 必须自带浏览器信任栅栏

- DSH webserver 本身无认证，只对 `/api` 加了 Host/Origin 栅栏；插件路由不继承。
- 做法：`src/host/request-trust.ts` 复刻 loopback Host + sec-fetch-site + Origin 同源校验；
  实测外域 Host / cross-site / Origin:null 均 403，loopback 200。前提是 DSH 只绑 loopback。

## LRN-20261202-011 413 不能先 destroy 请求

- 超限先 `req.destroy()` 再回包 → 客户端只会看到 ECONNRESET，413 送不到。
- 做法：先写 413（`connection: close`）再 `req.resume()` 排水；HTTP 集成测试覆盖。

## LRN-20261202-012 MCP 挂载要按 generation 串行

- 重启与在途 import 竞态会造成重复挂载、旧句柄丢失、状态被迟到结果覆盖。
- 做法：MountState 带 generation，mount/unmount 递增；迟到的 import 发现代次不符即丢弃；
  重启在 Host 侧排队；UI 重启按钮 disabled。

## LRN-20261202-013 运行时缓存与“重新检查”

- 30s 运行时缓存让“重新检查”名不副实；`GET /status?refresh=1` 强制刷新，restart 在 finally 清缓存。



## LRN-20261202-014 HMR 重挂失败会让插件"消失"

- 现象：改完 client bundle 构建后，左栏入口消失，必须重启 DSH。
- 根因：client-hmr 热重载会先 dispose 旧 fiber 再 entry.refresh()；我们的 apply 里
  ctx.locale.register('dsh-rea', ...) 第二次注册抛 duplicate error → apply 中断 → 入口无人注册。
  宿主页面不显示错误（HMR 只在 Host logger 里记）。
- 修复：locale 注册包 try/catch（保留旧词典继续），其余注册照常；实测 rebuild 后入口存活、
  重新点击页面正常，无需重启 DSH。
- 复现方法：页面打开时跑 npm run build，看入口是否消失、控制台是否只有 dispose 没有 apply。
