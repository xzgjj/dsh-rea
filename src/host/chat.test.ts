import { describe, expect, it } from 'vitest'

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import { runChat, type LlmLike } from './chat.js'

function fakeLlm(text: string): LlmLike {
  return {
    async prepareCall(_config, _signal, adjust) {
      const controls = adjust?.({}, {}) ?? {}
      return {
        config: controls,
        stream() {
          return (async function* () {
            yield { type: 'text-delta', text }
          })()
        },
      }
    },
  }
}

const selection = () => ({ provider: 'deepseek', model: 'deepseek-flash' })

describe('runChat', () => {
  it('parses a JSON reply and validates one op', async () => {
    const reply = JSON.stringify({
      reply: '开始分析',
      ops: [{ kind: 'decompile', target: 'D:\\a.exe', selector: 'main', provider: 'ghidra' }],
    })
    const response = await runChat({ llm: fakeLlm(reply), selection }, { message: '反编译 D:\\a.exe' })
    expect(response.reply).toBe('开始分析')
    expect(response.ops).toEqual([
      { kind: 'decompile', target: 'D:\\a.exe', selector: 'main', provider: 'ghidra' },
    ])
    expect(response.model).toBe('deepseek-flash')
  })

  it('drops invalid ops and keeps the raw text as reply', async () => {
    const reply = JSON.stringify({
      reply: '需要路径',
      ops: [{ kind: 'decompile', target: '', selector: '--bad' }],
    })
    const response = await runChat({ llm: fakeLlm(reply), selection }, { message: '看看' })
    expect(response.reply).toBe('需要路径')
    expect(response.ops).toEqual([])
  })

  it('turns non-JSON output into a plain reply', async () => {
    const response = await runChat(
      { llm: fakeLlm('请给出目标路径'), selection },
      { message: '帮我看看' },
    )
    expect(response.reply).toBe('请给出目标路径')
    expect(response.ops).toEqual([])
  })

  it('annotates a result as bullet notes', async () => {
    const response = await runChat(
      { llm: fakeLlm('- 长度 16\n- 逐位异或 0x5A\n- 失败弹窗'), selection },
      { mode: 'annotate', message: 'annotate', resultText: 'x' },
    )
    expect(response.notes).toEqual(['长度 16', '逐位异或 0x5A', '失败弹窗'])
  })

  it('uses a per-turn model override when supplied', async () => {
    const seen: Array<{ provider: string; model: string }> = []
    const llm: LlmLike = {
      async prepareCall(config) {
        seen.push({ provider: config.provider, model: config.model })
        return {
          config: {},
          stream() {
            return (async function* () {
              yield { type: 'text-delta', text: 'ok' }
            })()
          },
        }
      },
    }
    await runChat({ llm, selection }, { message: 'hi', model: { provider: 'p', model: 'm' } })
    expect(seen).toEqual([{ provider: 'p', model: 'm' }])
  })

  it('reports NO_MODEL when the Host has no llm service', async () => {
    await expect(runChat({}, { message: 'hi' })).rejects.toMatchObject({
      code: ERROR_CODES.NO_MODEL,
    })
  })

  it('reports MODEL_ERROR when the provider fails', async () => {
    const llm: LlmLike = {
      async prepareCall() {
        throw new Error('boom')
      },
    }
    await expect(runChat({ llm, selection }, { message: 'hi' })).rejects.toBeInstanceOf(ReaError)
  })
})
