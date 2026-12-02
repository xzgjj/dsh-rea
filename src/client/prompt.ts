/**
 * Starter prompts for the workbench's "start an investigation" panel.
 *
 * The prompt names the target and the evidence the agent should return; it is
 * deliberately provider-agnostic so the connected MCP server chooses.
 */

import type { TargetKind } from '../shared/contract.js'

const BY_KIND: Record<TargetKind, (path: string) => string> = {
  binary: path =>
    `用 REA 分析这个二进制：${path}\n` +
    '先用 binary_session 报告目标格式、架构和可用 provider，再反编译入口与关键函数，' +
    '每步给出证据（函数地址、伪代码片段）和限制说明。不要修改目标文件。',
  apk: path =>
    `用 REA 分析这个 Android 包：${path}\n` +
    '先看 manifest 与包信息，再按需反编译关键类，说明签名与资源来源，并给出证据和限制。',
  dotnet: path =>
    `用 REA 分析这个 .NET 程序集：${path}\n` +
    '列出类型与方法、关键调用链和外部依赖，给出证据与限制；需要时再深入 IL。',
  'javascript-bundle': path =>
    `用 REA 分析这个 JavaScript/Electron 包：${path}\n` +
    '先给出模块图与 IPC 边界，再解释关键功能的实现路径，并附来源位置与限制。',
  pcap: path =>
    `用 REA 分析这个抓包文件：${path}\n` +
    '列出端点、DNS/TLS/HTTP 摘要与可疑请求，给出可复核的证据与限制。',
  unknown: path =>
    `用 REA 调查这个目标：${path}\n` +
    '先识别目标类型与可用分析能力，再给出结论、证据和限制；不要执行目标代码。',
}

/**
 * Build the starter prompt for a target.
 *
 * @param kind - coarse target kind.
 * @param path - absolute target path.
 * @returns the prompt text.
 */
export function buildPrompt(kind: TargetKind, path: string): string {
  return BY_KIND[kind](path)
}
