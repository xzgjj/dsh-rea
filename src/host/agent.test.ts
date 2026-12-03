import { describe, expect, it, vi } from 'vitest'

import { ERROR_CODES, ReaError, type RunEvent } from '../shared/contract.js'
import {
  cancelAgentTurn,
  disposeAgents,
  liveAgentCount,
  MAX_LIVE_AGENTS,
  releaseAgent,
  runAgentTurn,
  TurnFailureError,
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
  readonly selections: Array<{ provider: string; model: string; reasoningEffort?: string }>
  /** Numeric event reads; lets a test prove the stats cursor does not rescan. */
  readonly eventReads: () => number
  /** Number of events currently in the session log. */
  readonly eventCount: () => number
}

interface HarnessOptions {
  resumeFails?: boolean
  holdIdle?: boolean
  holdTurn?: boolean
  exposeEvents?: boolean
  countReads?: boolean
  omitResultCallId?: boolean
  turnReason?: 'completed' | 'error' | 'blocked'
  turnReasonAt?: { turn: number; reason: 'completed' | 'error' | 'blocked' }
  agentError?: unknown
  agentErrorWithoutTurnEnd?: boolean
}

function makeHarness(options: HarnessOptions = {}): Harness {
  const deltas: string[] = []
  const messages: AgentMessageLike[] = []
  const injected: AgentMessageLike[] = []
  const sessionLog: unknown[] = []
  let reads = 0
  const counted =
    options.countReads === true
      ? new Proxy(sessionLog, {
          get(target, property, receiver) {
            if (typeof property === 'string' && /^\d+$/.test(property)) reads += 1
            return Reflect.get(target, property, receiver)
          },
        })
      : sessionLog
  const session = options.exposeEvents === false ? ({} as { readonly events: readonly unknown[] }) : { events: counted }
  let listener: ((session: unknown, event: unknown) => void) | null = null
  let errorListener: ((payload: { error?: unknown }) => void) | null = null
  const selections: Array<{ provider: string; model: string; reasoningEffort?: string }> = []
  let releaseIdle: (() => void) | null = null
  let pendingTurn: (() => void) | null = null
  let created = 0
  let resumed = 0
  let cancelled = 0
  const idle = new Promise<void>(resolve => {
    if (options.holdIdle || options.holdTurn) releaseIdle = resolve
    else resolve()
  })

  const push = (event: unknown): void => {
    sessionLog.push(event)
    listener?.(null, event)
  }

  const endTurn = (turn: number): void => {
    if (options.agentError !== undefined) errorListener?.({ error: options.agentError })
    if (options.agentErrorWithoutTurnEnd === true) return
    const configured =
      options.turnReasonAt?.turn === turn ? options.turnReasonAt.reason : options.turnReason
    if (configured === 'error') {
      push({ type: 'turn/end', data: { turn, reason: { kind: 'error', error: { message: 'provider exploded', code: 'AUTH' } } } })
      return
    }
    push({ type: 'turn/end', data: { turn, reason: { kind: configured ?? 'completed' } } })
  }

  const runTurn = (): void => {
    const turn = messages.length
    push({ type: 'turn/start', data: { turn } })
    push({ type: 'step/start', data: { turn, step: 1 } })
    push({
      type: 'assistant/chunk',
      data: { turn, step: 1, chunk: { type: 'reasoning-delta', index: 0, text: 'internal plan ' } },
    })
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
    endTurn(turn)
  }

  const agent: AgentLike = {
    status: 'idle',
    session,
    model: {
      current: () => selections[selections.length - 1],
      select(selection) {
        selections.push(selection)
      },
    },
    followup(message) {
      messages.push(message)
      if (options.holdTurn === true) pendingTurn = runTurn
      else runTurn()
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
    const on = ((name: string, fn: unknown) => {
      if (name === 'session/event') listener = fn as (session: unknown, event: unknown) => void
      if (name === 'agent/error') errorListener = fn as (payload: { error?: unknown }) => void
      return () => {}
    }) as unknown as AgentSetupContext['on']
    setup?.({
      on,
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
    selections,
    eventReads: () => reads,
    eventCount: () => sessionLog.length,
    release: () => {
      pendingTurn?.()
      pendingTurn = null
      releaseIdle?.()
    },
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
    expect(events.at(-1)).toMatchObject({ type: 'stats', stats: response.stats })
  })

  it('announces the injected context, reasoning deltas and timestamps', async () => {
    const harness = makeHarness({ resumeFails: true })
    const events: RunEvent[] = []
    const response = await runAgentTurn(harness.factory, {
      conversationId: 'c-context',
      message: 'where is the license check',
      cwd: 'D:\\dsh',
      model: { provider: 'deepseek', model: 'v4' },
      priorTurns: [
        { role: 'user', text: 'earlier question' },
        { role: 'assistant', text: 'earlier answer' },
      ],
      onEvent: event => events.push(event),
    })

    const context = events.find(event => event.type === 'context')
    expect(context).toBeDefined()
    if (context?.type !== 'context') return
    expect(context.items.map(item => item.id)).toEqual(['system', 'session', 'workspace', 'model', 'tools'])
    expect(context.items).toContainEqual({
      id: 'session',
      label: '会话',
      detail: '新建（回放最近 2 轮）',
    })
    expect(context.items).toContainEqual({ id: 'workspace', label: '工作目录', detail: 'D:\\dsh' })
    expect(events.every(event => typeof event.at === 'number' && event.at > 0)).toBe(true)

    const thinking = events.filter(event => event.type === 'thinking')
    expect(thinking.length).toBeGreaterThan(0)
    expect(thinking.map(event => (event.type === 'thinking' ? event.text : '')).join('')).toContain('plan')
    expect(response.context?.map(item => item.id)).toEqual(['system', 'session', 'workspace', 'model', 'tools'])
    // The same rows streamed live are returned for durable replay.
    expect(response.activity).toContainEqual(
      expect.objectContaining({ kind: 'context', state: 'done' }),
    )
    expect(response.activity).toContainEqual(
      expect.objectContaining({ kind: 'thinking', state: 'done' }),
    )
    // Reasoning stays out of the reply even though it is displayed live.
    expect(response.reply).toBe('hello')
  })

  it('selects the thinking level before step preparation', async () => {
    const harness = makeHarness({ resumeFails: true })
    await runAgentTurn(harness.factory, {
      conversationId: 'c-effort',
      message: 'think about it',
      model: { provider: 'deepseek', model: 'v4' },
      reasoningEffort: 'high',
    })
    expect(harness.selections.at(-1)).toEqual({
      provider: 'deepseek',
      model: 'v4',
      reasoningEffort: 'high',
    })
  })

  it('clears a remembered effort when the next turn asks for the provider default', async () => {
    const harness = makeHarness({ resumeFails: true })
    await runAgentTurn(harness.factory, {
      conversationId: 'c-effort-reset',
      message: 'first',
      model: { provider: 'p', model: 'm' },
      reasoningEffort: 'high',
    })
    await runAgentTurn(harness.factory, {
      conversationId: 'c-effort-reset',
      message: 'second',
      model: { provider: 'p', model: 'm' },
    })
    expect(harness.selections.at(-1)).toEqual({ provider: 'p', model: 'm' })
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

  it('honours the replay budget when recreating a session', async () => {
    const harness = makeHarness({ resumeFails: true })
    const turns = Array.from({ length: 10 }, (_, index) => ({
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      text: `t${String(index)}-${'x'.repeat(50)}`,
    }))
    await runAgentTurn(harness.factory, {
      conversationId: 'c-replay-budget',
      message: 'continue',
      model: { provider: 'p', model: 'm' },
      priorTurns: turns,
      replay: { turns: 2, chars: 10 },
    })
    const injected = harness.injected[0]?.content[0] as { type: string; text?: string } | undefined
    const text = injected?.text ?? ''
    expect(text).toContain('t9-xxxxxxxx')
    expect(text).not.toContain('t7-')
    expect(text.split('\n')).toHaveLength(3)
  })

  it('reports a pre-aborted turn with an empty partial', async () => {
    const harness = makeHarness()
    const controller = new AbortController()
    controller.abort()
    const run = runAgentTurn(harness.factory, {
      conversationId: 'c-pre-abort',
      message: 'x',
      model: { provider: 'p', model: 'm' },
      signal: controller.signal,
    })
    await expect(run).rejects.toBeInstanceOf(TurnFailureError)
    await expect(run).rejects.toMatchObject({
      code: ERROR_CODES.CANCELED,
      partial: { reply: '', state: 'interrupted', reason: 'aborted' },
    })
    expect(harness.created).toBe(0)
    expect(harness.cancelled).toBe(0)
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

  it('advances session-log totals incrementally across turns', async () => {
    const harness = makeHarness()
    const request = { conversationId: 'c-incremental', model: { provider: 'p', model: 'm' } } as const
    const first = await runAgentTurn(harness.factory, { ...request, message: 'one' })
    const second = await runAgentTurn(harness.factory, { ...request, message: 'two' })
    const third = await runAgentTurn(harness.factory, { ...request, message: 'three' })
    expect(first.stats).toMatchObject({ turns: 1, steps: 1, toolCalls: 1, inputTokens: 100 })
    expect(second.stats).toMatchObject({ turns: 2, steps: 2, toolCalls: 2, inputTokens: 200 })
    expect(third.stats).toMatchObject({
      turns: 3,
      steps: 3,
      toolCalls: 3,
      inputTokens: 300,
      outputTokens: 60,
      cacheReadTokens: 270,
    })
  })

  it('scans only newly appended session events', async () => {
    const harness = makeHarness({ countReads: true })
    const request = { conversationId: 'c-cursor', model: { provider: 'p', model: 'm' } } as const
    await runAgentTurn(harness.factory, { ...request, message: 'one' })
    const readsAfterFirst = harness.eventReads()
    const eventsAfterFirst = harness.eventCount()
    await runAgentTurn(harness.factory, { ...request, message: 'two' })
    expect(harness.eventCount()).toBeGreaterThan(eventsAfterFirst)
    // The second turn reads exactly the events it appended, not the log prefix.
    expect(harness.eventReads() - readsAfterFirst).toBe(harness.eventCount() - eventsAfterFirst)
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

  it('lets the newest input preempt the streaming turn', async () => {
    const harness = makeHarness({ holdIdle: true, holdTurn: true })
    const first = runAgentTurn(harness.factory, {
      conversationId: 'c-busy',
      message: 'one',
      model: { provider: 'p', model: 'm' },
    })
    await vi.waitFor(() => expect(harness.messages).toHaveLength(1))
    const second = runAgentTurn(harness.factory, {
      conversationId: 'c-busy',
      message: 'two',
      model: { provider: 'p', model: 'm' },
    })
    await expect(first).rejects.toMatchObject({ code: ERROR_CODES.CANCELED })
    harness.release()
    const reply = await second
    expect(reply.reply).toBe('hello')

    await expect(
      runAgentTurn(undefined, {
        conversationId: 'c-none',
        message: 'x',
        model: { provider: 'p', model: 'm' },
      }),
    ).rejects.toBeInstanceOf(ReaError)
  })

  it('cancels the agent and surfaces CANCELED when the stream aborts', async () => {
    const harness = makeHarness({ holdIdle: true, holdTurn: true })
    const controller = new AbortController()
    const run = runAgentTurn(harness.factory, {
      conversationId: 'c-abort',
      message: 'long',
      model: { provider: 'p', model: 'm' },
      signal: controller.signal,
    })
    await vi.waitFor(() => expect(harness.messages).toHaveLength(1))
    controller.abort()
    harness.release()
    await expect(run).rejects.toMatchObject({ code: ERROR_CODES.CANCELED })
    expect(harness.cancelled).toBe(1)
  })

  it('cancels one turn through the cancel endpoint and releases the conversation', async () => {
    const harness = makeHarness({ holdTurn: true })
    const first = runAgentTurn(harness.factory, {
      conversationId: 'c-remote-cancel',
      message: 'long',
      model: { provider: 'p', model: 'm' },
    })
    await vi.waitFor(() => expect(harness.messages).toHaveLength(1))
    expect(cancelAgentTurn('c-remote-cancel')).toBe(true)
    await expect(first).rejects.toMatchObject({ code: ERROR_CODES.CANCELED })
    expect(harness.cancelled).toBe(1)
    expect(cancelAgentTurn('c-remote-cancel')).toBe(false)

    const secondHarness = makeHarness()
    const second = await runAgentTurn(secondHarness.factory, {
      conversationId: 'c-remote-cancel-next',
      message: 'again',
      model: { provider: 'p', model: 'm' },
    })
    expect(second.reply).toBe('hello')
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

  it('surfaces turn/end error, keeps the handle, and lets the next turn run', async () => {
    const harness = makeHarness({ turnReasonAt: { turn: 1, reason: 'error' } })
    await expect(
      runAgentTurn(harness.factory, {
        conversationId: 'c-turn-error',
        message: 'one',
        model: { provider: 'p', model: 'm' },
      }),
    ).rejects.toMatchObject({ code: ERROR_CODES.PROVIDER_ERROR, message: 'provider exploded（AUTH）' })
    // A failed turn no longer destroys the conversation handle.
    expect(harness.handle.dispose).toHaveBeenCalledTimes(0)

    const second = await runAgentTurn(harness.factory, {
      conversationId: 'c-turn-error',
      message: 'two',
      model: { provider: 'p', model: 'm' },
    })
    expect(second.reply).toBe('hello')
    // Same live agent, so the second prompt reuses it instead of resuming.
    expect(harness.messages).toHaveLength(2)
    expect(harness.resumed).toBe(1)
  })

  it('fails fast on agent/error without waiting for a turn boundary', async () => {
    const harness = makeHarness({ agentError: new Error('tool bridge died'), agentErrorWithoutTurnEnd: true })
    await expect(
      runAgentTurn(harness.factory, {
        conversationId: 'c-agent-error',
        message: 'one',
        model: { provider: 'p', model: 'm' },
        turnTimeoutMs: 10_000,
      }),
    ).rejects.toMatchObject({ code: ERROR_CODES.PROVIDER_ERROR, message: 'tool bridge died' })
    expect(harness.handle.dispose).toHaveBeenCalledTimes(0)
  })

  it('times out a silent turn, releases the conversation, and accepts the next turn', async () => {
    const harness = makeHarness({ holdIdle: true, holdTurn: true })
    const first = runAgentTurn(harness.factory, {
      conversationId: 'c-timeout',
      message: 'one',
      model: { provider: 'p', model: 'm' },
      turnTimeoutMs: 25,
    })
    await expect(first).rejects.toMatchObject({ code: ERROR_CODES.TIMEOUT })
    expect(harness.cancelled).toBe(1)
    expect(harness.handle.dispose).toHaveBeenCalledTimes(0)

    const second = runAgentTurn(harness.factory, {
      conversationId: 'c-timeout',
      message: 'two',
      model: { provider: 'p', model: 'm' },
      turnTimeoutMs: 10_000,
    })
    setTimeout(() => harness.release(), 20)
    await expect(second).resolves.toMatchObject({ reply: 'hello' })
  })
})

describe('warm handle lifecycle', () => {
  it('releaseAgent disposes the handle and rebuilds on the next turn', async () => {
    const harness = makeHarness()
    await runAgentTurn(harness.factory, {
      conversationId: 'c-release',
      message: 'one',
      model: { provider: 'p', model: 'm' },
    })
    await releaseAgent('c-release')
    expect(harness.handle.dispose).toHaveBeenCalledTimes(1)

    await runAgentTurn(harness.factory, {
      conversationId: 'c-release',
      message: 'two',
      model: { provider: 'p', model: 'm' },
    })
    // A released conversation resumes or creates a fresh session.
    expect(harness.resumed + harness.created).toBe(2)
    await releaseAgent('c-release')
  })

  it('keeps at most MAX_LIVE_AGENTS warm handles', async () => {
    const harness = makeHarness()
    for (let index = 0; index < MAX_LIVE_AGENTS + 2; index += 1) {
      await runAgentTurn(harness.factory, {
        conversationId: `c-warm-${index}`,
        message: 'hello',
        model: { provider: 'p', model: 'm' },
      })
    }
    expect(liveAgentCount()).toBeLessThanOrEqual(MAX_LIVE_AGENTS)
    await disposeAgents()
    expect(liveAgentCount()).toBe(0)
  })
})
