# stage-14 独立评审 1：安全与算法

结论：**PASS WITH NITS**（评审后 NIT 已修，复审 PASS）。

评审对象：`main..stage-14` 的 10 个提交 + 工作树。评审方式：只读代码、`git diff`、
`npm test -- src/host/web-tools.test.ts src/client/trajectory.test.ts src/client/components.test.ts`
与本机 HTTP 实测；未改 `src/`。

## 阻断项

无。

## P1

无。

## P2（已修或已登记）

1. **Teredo 隧道未拦截**（已修）：`2001:0000::/32` 可把流量隧道到任意 IPv4，原检查只覆盖
   `2001:db8::/32` 与 `2002::/16`。已在 `src/host/web-tools.ts` 的 `isPrivateIpv6` 增加
   `g0===0x2001 && g1===0x0000`，并补 `[2001:0000::1]` 用例。
2. **SSE 断连收尾**（已修）：`writeSse` 的 `finally` 只 `generator.return()`，若客户端先结束
   响应而 controller 未 abort，后端 task 仍可能继续。已补 `controller.abort()`，与
   `frames.return()` 同处 finally。
3. **TOCTOU 残余**（登记）：DNS 校验与实际 connect 之间仍可能被重绑定；彻底修复需自定义
   `undici` dispatcher 固定解析地址，本轮不引入依赖，已在报告声明。

## 已验证

- `checkPublicUrl` 对 `[::ffff:127.0.0.1]`、`[::ffff:7f00:1]`、`[::]`、`[fc00::1]`、`[fe80::1]`、
  `[ff02::1]`、`100.64.0.1`、`192.0.2.1`、`198.18.0.1`、`[2001:0000::1]` 全部拒绝。
- `rea_web_fetch` 在执行 `fetch` 前返回 JSON error；本地 127.0.0.1 服务原可被
  `http://[::ffff:127.0.0.1]:PORT/` 读取（实测 200 SECRET），修复后工具层拒绝。
- `useMemo` 派生 + `React.memo(TurnRow)` + Markdown 400 条 LRU 不改变渲染结果；
  `trajectory.test` 断言 `withLiveRound` 不再修改输入 `view.rounds[].widthPct`。
- SSE 队列头指针保持帧序；`http.integration` 6 例与 `routes.test` 26 例通过。

## 实际命令

```text
git log --oneline main..HEAD
npm test -- src/host/web-tools.test.ts src/client/trajectory.test.ts src/client/components.test.ts
npm test -- src/host/routes.test.ts test/http.integration.test.ts
```
