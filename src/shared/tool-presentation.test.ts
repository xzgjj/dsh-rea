import { describe, expect, it } from 'vitest'

import {
  THINKING_TAIL_LIMIT,
  TOOL_PAYLOAD_LIMIT,
  TOOL_SUMMARY_LIMIT,
  oneLine,
  presentToolCall,
  thinkingTail,
  toolArgumentSummary,
  toolLabel,
  toolPayload,
  toolRowText,
} from './tool-presentation.js'

describe('tool presentation', () => {
  it('maps built-in tool names to Chinese action labels', () => {
    expect(toolLabel('terminal')).toBe('运行命令')
    expect(toolLabel('bash')).toBe('运行命令')
    expect(toolLabel('read')).toBe('读取文件')
    expect(toolLabel('apply_patch')).toBe('应用补丁')
    expect(toolLabel('rea_web_search')).toBe('联网搜索')
    expect(toolLabel('unknown_tool')).toBe('unknown_tool')
  })

  it('maps MCP REA tool names and keeps an unknown suffix visible', () => {
    expect(toolLabel('mcp__rea__analyze_function')).toBe('分析函数')
    expect(toolLabel('mcp__rea__get_evidence_bundle')).toBe('导出证据')
    expect(toolLabel('mcp__rea__some_new_tool')).toBe('REA some_new_tool')
  })

  it('picks the primary argument in priority order and flattens it', () => {
    expect(toolArgumentSummary('rea_web_search', '{"query":"网络通信 加密"}')).toBe('网络通信 加密')
    expect(toolArgumentSummary('open_binary', '{"target":"a.exe","selector":"main"}')).toBe('a.exe')
    expect(toolArgumentSummary('terminal', '{"command":"echo 1\\necho 2"}')).toBe('echo 1')
    expect(toolArgumentSummary('unknown_tool', '{"foo":"bar"}')).toBe('foo=bar')
    expect(toolArgumentSummary('unknown_tool', 'plain text')).toBe('plain text')
    expect(toolArgumentSummary('unknown_tool', '')).toBe('')
    expect(toolArgumentSummary('terminal', '{"command":"  "}')).toBe('')
  })

  it('bounds the summary to the row limit', () => {
    const long = 'x'.repeat(TOOL_SUMMARY_LIMIT + 20)
    const summary = toolArgumentSummary('rea_web_search', JSON.stringify({ query: long }))
    expect(summary.length).toBeLessThanOrEqual(TOOL_SUMMARY_LIMIT + 1)
    expect(summary.endsWith('…')).toBe(true)
  })

  it('presents a call as label plus summary', () => {
    expect(presentToolCall('terminal', '{"command":"npm test"}')).toEqual({
      label: '运行命令',
      summary: 'npm test',
    })
  })

  it('keeps the summary on success and swaps it for the error headline on failure', () => {
    expect(toolRowText('npm test', 'all green', true)).toBe('npm test')
    expect(toolRowText('npm test', 'Error: tool call aborted', false)).toBe('Error: tool call aborted')
    expect(toolRowText('npm test', '', undefined)).toBe('npm test')
    expect(toolRowText('', 'line one\nline two', true)).toBe('')
  })

  it('strips ANSI escapes and bounds the expanded payload', () => {
    const payload = toolPayload('\u001b[31mred\u001b[0m\n' + 'y'.repeat(TOOL_PAYLOAD_LIMIT + 50))
    expect(payload.startsWith('red\n')).toBe(true)
    expect(payload).not.toContain('\u001b[')
    expect(payload.length).toBeLessThanOrEqual(TOOL_PAYLOAD_LIMIT + 1)
    expect(payload.endsWith('…')).toBe(true)
  })

  it('shows only the newest non-empty thinking line as the live tail', () => {
    const text = 'first line\n\nsecond line\n   \nthird line'
    expect(thinkingTail(text, 140)).toBe('third line')
    expect(thinkingTail('single', 140)).toBe('single')
    expect(thinkingTail('', 140)).toBe('')
    const long = 'z'.repeat(THINKING_TAIL_LIMIT + 10)
    expect(thinkingTail(long).length).toBe(THINKING_TAIL_LIMIT + 1)
  })

  it('collapses whitespace for single-line rows', () => {
    expect(oneLine('a\n b\tc', 20)).toBe('a b c')
    expect(oneLine('abcdef', 4)).toBe('abcd…')
  })
})
