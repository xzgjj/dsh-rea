import { describe, expect, it, vi } from 'vitest'

import { ERROR_CODES, ReaError, type RunEvent } from '../shared/contract.js'
import {
  disposeAgents,
  runAgentTurn,
  type AgentFactoryLike,
  type AgentHandleLike,
  type AgentLike,
  type AgentMessageLike,
  type AgentSetupContext,
} from './agent.js'

interface Harness {
  readonly factory: AgentFactoryLike
  readonly handle: AgentHandleLike
  readonly deltas: string[]
  readonly messages: AgentMessageLike[]
  readonly injected: AgentMessageLike[]
  readonly created: number
  readonly resumed: number
  readonly cancelled: number
  readonly release: () => void
}

function makeHarness(options: { resumeFails?: boolean; holdIdle?: boolean; exposeEvents?: boolean; omitResultCallId?: boolean } = {}): Harness {
  const deltas: string[] = []
  const messages: AgentMessageLike[] = []
  const injected: AgentMessageLike[] = []
  const sessionLog: unknown[] = []
  const session = options.exposeEvents === false ? ({} as { readonly events: readonly unknown[] }) : { events: sessionLog }
  let listener: ((session: unknown, event: unknown) => void) | null = null
  let releaseIdle: (() => void) | null = null
  let created = 0
  let resumed = 0
  let cancelled = 0
  const idle = new Promise<void>(resolve => {
    if (!options.holdIdle) resolve()
    else releaseIdle = resolve
  })

  const push = (event: unknown): void => {
    sessionLog.push(event)
    listener?.(null, event)
  }

  const agent: AgentLike = {
    status: 'idle',
    session,
    followup(message) {
      messages.push(message)
      const turn = messages.length
      push({ type: 'turn/start', data: { turn } })
      push({ type: 'step/start', data: { turn, step: 1 } })
      push({ type: 'assistant/chunk', data: { chunk: { type: 'text-delta', text: 'hel' } } })
      push({ type: 'tool/call', data: { callId: 'c1', name: 'mcp__rea__strings', arguments: '{"limit":2}' } })
      push({
        type: 'tool/result',
        data: {
          message: {
            content: [
              {
                type: 'tool-result',
                ...(options.omitResultCallId === true ? {} : { toolCallId: 'c1' }),
                isError: false,
                content: [{ type: 'text', text: 'two strings' }],
              },
            ],
          },
        },
      })
      push({ type: 'assistant/chunk', data: { chunk: { type: 'text-delta', text: 'lo' } } })
      push({
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'reasoning', text: 'internal plan must not leak' },
              { type: 'text', text: 'hello' },
            ],
          },
          usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 90 },
        },
      })
      push({ type: 'request/context', data: { contextWindow: 1000 } })
      push({ type: 'step/end', data: { turn, step: 1 } })
      push({ type: 'turn/end', data: { turn } })
    },
    inject(message) {
      injected.push(message)
    },
    cancel() {
      cancelled += 1
    },
    whenIdle() {
      return idle
    },
  }

  const handle: AgentHandleLike = { agent, dispose: vi.fn(async () => {}) }

  /** Simulates the Harness calling setup with a real scoped context. */
  const install = (setup: ((ctx: AgentSetupContext) => void) | undefined): void => {
    setup?.({
      on: (_name, fn) => {
        listener = fn
        return () => {}
      },
      systemPrompt: { section: () => () => {} },
    })
  }

  const factory: AgentFactoryLike = {
    async create(optionsCreate) {
      created += 1
      install(optionsCreate.setup)
      return handle
    },
    async resume(optionsResume) {
      resumed += 1
      if (options.resumeFails === true) throw new Error('missing session')
      install(optionsResume.setup)
      return handle
    },
  }

  return {
    factory,
    handle,
    deltas,
    messages,
    injected,
    get created() {
      return created
    },
    get resumed() {
      return resumed
    },
    get cancelled() {
      return cancelled
    },
    release: () => releaseIdle?.(),
  }
}

describe('runAgentTurn', () => {
  it('streams deltas and maps tool/step/stats events', async () => {
    const harness = makeHarness({ resumeFails: true })
    const events: RunEvent[] = []
    const response = await runAgentTurn(harness.factory, {
      conversationId: 'c-test',
      message: 'list strings',
      cwd: 'D:\\samples',
      model: { provider: 'p', model: 'm' },
      onDelta: text => harness.deltas.push(text),
      onEvent: event => events.push(event),
    })

    expect(harness.created).toBe(1)
    expect(response.reply).toBe('hello')
    expect(harness.deltas.join('')).toBe('hello')
    expect(response.trace).toEqual([
      { callId: 'c1', name: 'mcp__rea__strings', arguments: '{"limit":2}', result: 'two strings', ok: true },
    ])
    expect(response.stats).toMatchObject({
      turns: 1,
      steps: 1,
      toolCalls: 1,
      inputTokens: 100,
      outputTokens: 20,
      cacheReadTokens: 90,
      contextPercent: 19,
    })
    expect(events.filter(event => event.type === 'step')).toHaveLength(2)
    expect(events.filter(event => event.type === 'tool')).toHaveLength(2)
    expect(events.at(-1)).toEqual({ type: 'stats', stats: response.stats })
  })

  it('matches a result without a call id to the newest pending call', async () => {
    const harness = makeHarness({ omitResultCallId: true })
    const events: RunEvent[] = []
    const response = await runAgentTurn(harness.factory, {
      conversationId: 'c-result',
      message: 'trace',
      model: { provider: 'p', model: 'm' },
      onEvent: event => events.push(event),
    })
    expect(response.trace?.[0]).toMatchObject({ name: 'mcp__rea__strings', result: 'two strings', ok: true })
    expect(events.filter(event => event.type === 'tool' && event.phase === 'result')).toHaveLength(1)
  })

  it('falls back to create and injects prior context', async () => {
    const harness = makeHarness({ resumeFails: true })
    await runAgentTurn(harness.factory, {
      conversationId: 'c-prior',
      message: 'continue',
      model: { provider: 'p', model: 'm' },
      priorTurns: [
        { role: 'user', text: 'first question' },
        { role: 'assistant', text: 'first answer' },
      ],
    })
    expect(harness.injected).toHaveLength(1)
    expect(harness.injected[0]?.content[0]).toMatchObject({ type: 'text' })
    expect(harness.messages).toHaveLength(1)
  })

  it('reuses one live agent across turns', async () => {
    const harness = makeHarness()
    await runAgentTurn(harness.factory, {
      conversationId: 'c-reuse',
      message: 'one',
      model: { provider: 'p', model: 'm' },
    })
    await runAgentTurn(harness.factory, {
      conversationId: 'c-reuse',
      message: 'two',
      model: { provider: 'p', model: 'm' },
    })
    expect(harness.resumed).toBe(1)
    expect(harness.messages).toHaveLength(2)
  })

  it('accumulates run totals when the Host exposes no session log', async () => {
    const harness = makeHarness({ exposeEvents: false })
    const first = await runAgentTurn(harness.factory, {
      conversationId: 'c-totals',
      message: 'one',
      model: { provider: 'p', model: 'm' },
    })
    const second = await runAgentTurn(harness.factory, {
      conversationId: 'c-totals',
      message: 'two',
      model: { provider: 'p', model: 'm' },
    })
    expect(first.stats).toMatchObject({ turns: 1, steps: 1, toolCalls: 1, inputTokens: 100 })
    expect(second.stats).toMatchObject({
      turns: 2,
      steps: 2,
      toolCalls: 2,
      inputTokens: 200,
      outputTokens: 40,
      cacheReadTokens: 180,
    })
  })

  it('continues cumulative totals from the stored assistant turn', async () => {
    const harness = makeHarness({ exposeEvents: false })
    const response = await runAgentTurn(harness.factory, {
      conversationId: 'c-prior-stats',
      message: 'next',
      model: { provider: 'p', model: 'm' },
      priorStats: {
        turns: 2,
        steps: 3,
        toolCalls: 1,
        inputTokens: 500,
        outputTokens: 50,
        cacheReadTokens: 900,
        contextPercent: 10,
        durationMs: 1000,
        tokensPerSecond: 50,
      },
    })
    expect(response.stats).toMatchObject({
      turns: 3,
      steps: 4,
      toolCalls: 2,
      inputTokens: 600,
      outputTokens: 70,
      cacheReadTokens: 990,
    })
  })

  it('rejects a second concurrent turn and a missing factory', async () => {
    const harness = makeHarness({ holdIdle: true })
    const first = runAgentTurn(harness.factory, {
      conversationId: 'c-busy',
      message: 'one',
      model: { provider: 'p', model: 'm' },
    })
    await expect(
      runAgentTurn(harness.factory, {
        conversationId: 'c-busy',
        message: 'two',
        model: { provider: 'p', model: 'm' },
      }),
    ).rejects.toMatchObject({ code: ERROR_CODES.CANCELED })
    harness.release()
    await first

    await expect(
      runAgentTurn(undefined, {
        conversationId: 'c-none',
        message: 'x',
        model: { provider: 'p', model: 'm' },
      }),
    ).rejects.toBeInstanceOf(ReaError)
  })

  it('cancels the agent and surfaces CANCELED when the stream aborts', async () => {
    const harness = makeHarness({ holdIdle: true })
    const controller = new AbortController()
    const run = runAgentTurn(harness.factory, {
      conversationId: 'c-abort',
      message: 'long',
      model: { provider: 'p', model: 'm' },
      signal: controller.signal,
    })
    controller.abort()
    harness.release()
    await expect(run).rejects.toMatchObject({ code: ERROR_CODES.CANCELED })
    expect(harness.cancelled).toBe(1)
  })

  it('disposes live handles', async () => {
    const harness = makeHarness()
    await runAgentTurn(harness.factory, {
      conversationId: 'c-dispose',
      message: 'x',
      model: { provider: 'p', model: 'm' },
    })
    await disposeAgents()
    expect(harness.handle.dispose).toHaveBeenCalledTimes(1)
  })
})
