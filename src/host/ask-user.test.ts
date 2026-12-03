import { describe, expect, it, vi } from 'vitest'

import {
  QuestionChannel,
  asAnswerBatch,
  cancelAllQuestions,
  cancelQuestions,
  pendingQuestions,
  questionChannelFor,
  registerAskUserTool,
  respondQuestion,
  subscribeQuestions,
  type QuestionFrame,
} from './question-channel.js'
import {
  QuestionProtocolError,
  assertIntents,
  parseAskUserArgs,
  parseRecommendedLabel,
  renderAnswer,
  validateAnswerBatch,
  type AskUserQuestionItem,
} from './user-questions.js'

const QUESTIONS: AskUserQuestionItem[] = [
  { id: 'pkg', question: 'Which package manager?', options: [{ label: 'pnpm (Recommended)' }, { label: 'npm' }] },
]

describe('parseAskUserArgs', () => {
  it('normalises multi_select and keeps optional fields', () => {
    expect(parseAskUserArgs({
      questions: [{ id: 'a', question: 'q', header: 'Confirm', detail: '# plan', multi_select: true, intent: { kind: 'plan-review', approve: 'Go' } }],
    })).toEqual([{
      id: 'a',
      question: 'q',
      header: 'Confirm',
      detail: '# plan',
      multiSelect: true,
      intent: { kind: 'plan-review', approve: 'Go' },
    }])
  })

  it('rejects malformed shapes with INVALID_ARGUMENTS', () => {
    const cases = [
      {},
      { questions: 'x' },
      { questions: [{ question: 'q' }] },
      { questions: [{ id: 'a' }] },
      { questions: [{ id: 'a', question: 'q', options: [{ label: ' ' }] }] },
      { questions: [{ id: 'a', question: 'q', multi_select: 'yes' }] },
      { questions: [{ id: 'a', question: 'q', intent: { kind: 'vote', approve: 'x' } }] },
    ]
    for (const args of cases) {
      expect(() => parseAskUserArgs(args)).toThrowError(QuestionProtocolError)
      try {
        parseAskUserArgs(args)
      } catch (error) {
        expect((error as QuestionProtocolError).code).toBe('INVALID_ARGUMENTS')
      }
    }
  })

  it('drops an empty option list so the UI falls back to free text', () => {
    expect(parseAskUserArgs({ questions: [{ id: 'a', question: 'q', options: [] }] })).toEqual([{ id: 'a', question: 'q' }])
  })
})

describe('assertIntents', () => {
  it('accepts a plan review whose approve label is one of the options', () => {
    expect(() => assertIntents([{
      id: 'plan',
      question: 'Approve?',
      detail: '# plan',
      options: [{ label: 'Go' }, { label: 'Stop' }],
      intent: { kind: 'plan-review', approve: 'Go' },
    }])).not.toThrow()
  })

  it('refuses an approve label outside the options and a review without detail', () => {
    expect(() => assertIntents([{
      id: 'plan', question: 'Approve?', detail: '# plan',
      options: [{ label: 'Go' }], intent: { kind: 'plan-review', approve: 'Ship' },
    }])).toThrowError(/names none of its options/)
    expect(() => assertIntents([{
      id: 'plan', question: 'Approve?',
      options: [{ label: 'Go' }], intent: { kind: 'plan-review', approve: 'Go' },
    }])).toThrowError(/without the detail/)
  })
})

describe('validateAnswerBatch', () => {
  it('accepts labels, custom text and skips', () => {
    const questions: AskUserQuestionItem[] = [
      { id: 'a', question: 'one', options: [{ label: 'x' }] },
      { id: 'b', question: 'many', multiSelect: true, options: [{ label: 'x' }, { label: 'y' }] },
      { id: 'c', question: 'free' },
    ]
    expect(validateAnswerBatch(questions, [
      { id: 'a', selected: ['x'] },
      { id: 'b', selected: ['x', 'y'], custom: 'more' },
      { id: 'c', selected: [], custom: 'text' },
    ])).toBe(true)
    expect(validateAnswerBatch(questions, [
      { id: 'a', selected: [] },
      { id: 'b', selected: [] },
      { id: 'c', selected: [] },
    ])).toBe(true)
  })

  it('rejects every protocol violation', () => {
    const questions: AskUserQuestionItem[] = [
      { id: 'a', question: 'one', options: [{ label: 'x' }, { label: 'y' }] },
      { id: 'b', question: 'two' },
    ]
    const bad: Array<[string, unknown]> = [
      ['count', [{ id: 'a', selected: ['x'] }]],
      ['id', [{ id: 'z', selected: ['x'] }, { id: 'b', selected: [] }]],
      ['unknown label', [{ id: 'a', selected: ['q'] }, { id: 'b', selected: [] }]],
      ['duplicate', [{ id: 'a', selected: ['x', 'x'] }, { id: 'b', selected: [] }]],
      ['two labels on single', [{ id: 'a', selected: ['x', 'y'] }, { id: 'b', selected: [] }]],
      ['custom plus selected', [{ id: 'a', selected: ['x'], custom: ' y' }, { id: 'b', selected: [] }]],
      ['blank custom', [{ id: 'a', selected: [], custom: '  ' }, { id: 'b', selected: [] }]],
    ]
    for (const [label, answers] of bad) {
      expect(validateAnswerBatch(questions, answers as never), label).toBe(false)
    }
  })
})

describe('recommended labels and rendering', () => {
  it('strips both suffixes and never returns an empty label', () => {
    expect(parseRecommendedLabel('pnpm (Recommended)')).toEqual({ label: 'pnpm', recommended: true })
    expect(parseRecommendedLabel('pnpm（推荐）')).toEqual({ label: 'pnpm', recommended: true })
    expect(parseRecommendedLabel('npm')).toEqual({ label: 'npm', recommended: false })
    expect(parseRecommendedLabel('npm (recommended-ish)')).toEqual({ label: 'npm (recommended-ish)', recommended: false })
    expect(parseRecommendedLabel('(Recommended)')).toEqual({ label: '(Recommended)', recommended: true })
  })

  it('renders the compact JSON the model reads', () => {
    expect(renderAnswer({ answers: [{ id: 'a', selected: ['x'] }, { id: 'b', selected: [], custom: 'n' }] }))
      .toBe('{"answers":[{"id":"a","selected":["x"]},{"id":"b","selected":[],"custom":"n"}]}')
  })
})

describe('QuestionChannel', () => {
  it('broadcasts a requested frame and resolves it once', async () => {
    const channel = new QuestionChannel('c1', () => 'rpc-1')
    const frames: QuestionFrame[] = []
    channel.subscribe(frame => frames.push(frame))
    const pending = channel.ask({ questions: QUESTIONS })
    expect(frames[0]).toEqual({ type: 'question/requested', conversationId: 'c1', rpcId: 'rpc-1', questions: QUESTIONS })
    expect(channel.pendingCount).toBe(1)
    expect(channel.respond('rpc-1', { ok: true, answer: { answers: [{ id: 'pkg', selected: ['pnpm (Recommended)'] }] } }))
      .toEqual({ accepted: true })
    await expect(pending).resolves.toEqual({ answers: [{ id: 'pkg', selected: ['pnpm (Recommended)'] }] })
    expect(frames[1]).toEqual({ type: 'question/resolved', conversationId: 'c1', rpcId: 'rpc-1', outcome: 'answered' })
    expect(channel.respond('rpc-1', { ok: true, answer: { answers: [] } })).toEqual({ accepted: false, reason: 'not-pending' })
  })

  it('keeps a rejected answer pending so the UI can retry', () => {
    const channel = new QuestionChannel('c2', () => 'rpc-1')
    const pending = channel.ask({ questions: QUESTIONS })
    pending.catch(() => { /* settled by cancelAll below */ })
    expect(channel.respond('rpc-1', { ok: true, answer: { answers: [{ id: 'nope', selected: [] }] } }))
      .toEqual({ accepted: false, reason: 'bad-response' })
    expect(channel.pendingCount).toBe(1)
    expect(channel.respond('rpc-1', { ok: false, code: 'cancelled' })).toEqual({ accepted: true })
    return expect(pending).rejects.toMatchObject({ code: 'ASK_CANCELLED' })
  })

  it('rejects an already-aborted signal without broadcasting', async () => {
    const channel = new QuestionChannel('c3')
    const frames: QuestionFrame[] = []
    channel.subscribe(frame => frames.push(frame))
    const controller = new AbortController()
    controller.abort()
    await expect(channel.ask({ questions: QUESTIONS, signal: controller.signal }))
      .rejects.toMatchObject({ code: 'ASK_ABORTED' })
    expect(frames).toHaveLength(0)
    expect(channel.pendingCount).toBe(0)
  })

  it('cancels everything on dispose so no promise dangles', async () => {
    const channel = new QuestionChannel('c4')
    const first = channel.ask({ questions: QUESTIONS })
    const second = channel.ask({ questions: [{ id: 'b', question: 'again?' }] })
    channel.cancelAll()
    expect(channel.pendingCount).toBe(0)
    await expect(first).rejects.toMatchObject({ code: 'ASK_ABORTED' })
    await expect(second).rejects.toMatchObject({ code: 'ASK_ABORTED' })
  })

  it('never overwrites a pending entry when ids collide', () => {
    const channel = new QuestionChannel('c5', () => 'same')
    const first = channel.ask({ questions: QUESTIONS })
    const second = channel.ask({ questions: [{ id: 'b', question: 'again?' }] })
    first.catch(() => { /* settled below */ })
    second.catch(() => { /* settled below */ })
    expect(channel.pendingCount).toBe(2)
    expect(channel.respond('same', { ok: true, answer: { answers: [{ id: 'pkg', selected: ['npm'] }] } }))
      .toEqual({ accepted: true })
    expect(channel.respond('same-2', { ok: true, answer: { answers: [{ id: 'b', selected: [] }] } }))
      .toEqual({ accepted: true })
  })
})

describe('question registry', () => {
  it('exposes pending frames and routes responses through the registry', async () => {
    const conversationId = 'registry-1'
    const frames: QuestionFrame[] = []
    const unsubscribe = subscribeQuestions(conversationId, frame => frames.push(frame))
    const channel = questionChannelFor(conversationId)
    const pending = channel.ask({ questions: QUESTIONS })
    expect(pendingQuestions(conversationId)).toHaveLength(1)
    expect(frames).toHaveLength(1)
    const rpcId = (frames[0] as Extract<QuestionFrame, { type: 'question/requested' }>).rpcId
    expect(respondQuestion({
      conversationId,
      rpcId,
      response: { ok: true, answer: { answers: [{ id: 'pkg', selected: ['pnpm (Recommended)'] }] } },
    })).toEqual({ accepted: true })
    await expect(pending).resolves.toMatchObject({ answers: [{ id: 'pkg' }] })
    expect(pendingQuestions(conversationId)).toHaveLength(0)
    unsubscribe()
    cancelQuestions(conversationId)
  })

  it('answers not-pending for unknown conversations and clears on unload', () => {
    expect(respondQuestion({
      conversationId: 'never-seen',
      rpcId: 'x',
      response: { ok: false, code: 'cancelled' },
    })).toEqual({ accepted: false, reason: 'not-pending' })
    cancelAllQuestions()
    expect(pendingQuestions('registry-2')).toHaveLength(0)
  })
})

describe('registerAskUserTool', () => {
  it('registers one tool on a scope that exposes tools', () => {
    const register = vi.fn()
    registerAskUserTool({ tools: { register } }, 'tool-1')
    expect(register).toHaveBeenCalledTimes(1)
    expect(register.mock.calls[0]?.[0]).toMatchObject({ name: 'ask_user_question' })
  })

  it('stays silent when the scope has no tools or the registry throws', () => {
    expect(() => registerAskUserTool({}, 'tool-2')).not.toThrow()
    expect(() => registerAskUserTool({ tools: { register: () => { throw new Error('full') } } }, 'tool-3')).not.toThrow()
  })

  it('returns the rendered batch and turns protocol failures into JSON', async () => {
    const conversationId = 'tool-4'
    let tool: { execute(args: unknown, exec: { signal?: AbortSignal }): Promise<string> } | undefined
    registerAskUserTool({
      tools: { register: definition => { tool = definition } },
    }, conversationId)
    expect(tool).toBeDefined()

    const frames: QuestionFrame[] = []
    subscribeQuestions(conversationId, frame => frames.push(frame))
    const running = tool?.execute({ questions: QUESTIONS }, {})
    expect(frames).toHaveLength(1)
    const rpcId = (frames[0] as Extract<QuestionFrame, { type: 'question/requested' }>).rpcId
    expect(respondQuestion({
      conversationId,
      rpcId,
      response: { ok: true, answer: { answers: [{ id: 'pkg', selected: ['npm'] }] } },
    })).toEqual({ accepted: true })
    await expect(running).resolves.toBe('{"answers":[{"id":"pkg","selected":["npm"]}]}')

    await expect(tool?.execute({ questions: [{ id: '' }] }, {})).resolves.toBe(
      '{"error":{"name":"QuestionProtocolError","code":"INVALID_ARGUMENTS","message":"questions[0].id is required"}}',
    )
  })
})

describe('asAnswerBatch', () => {
  it('accepts the documented shape and refuses everything else', () => {
    expect(asAnswerBatch({ answers: [{ id: 'a', selected: [], custom: 'x' }] }))
      .toEqual({ answers: [{ id: 'a', selected: [], custom: 'x' }] })
    for (const value of [null, {}, { answers: 'x' }, { answers: [{}] }, { answers: [{ id: 'a', selected: [1] }] }]) {
      expect(asAnswerBatch(value)).toBeNull()
    }
  })
})
