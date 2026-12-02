/**
 * Workbench UI, rendered as the main panel behind the left-rail entry.
 *
 * The component tree is built with the host-provided React runtime; the module
 * itself never imports React at runtime. Every visible string goes through the
 * bound locale translator.
 */

import type { CSSProperties, FC, ReactElement, ReactNode } from 'react'
import type * as ReactNamespace from 'react'

import {
  JOB_KINDS,
  formatDuration,
  type CatalogView,
  type JobKind,
  type JobRequest,
  type JobView,
  type StatusSnapshot,
} from '../shared/contract.js'
import {
  ApiError,
  chat,
  cancelJob,
  getCatalog,
  getStatus,
  isFinished,
  listJobs,
  restartServer,
  startJob,
  waitForJob,
  type FetchLike,
} from './api.js'
import { CONTRACT_VERSION } from '../shared/contract.js'
import { toolSummary } from './tool-locale.js'

/** The host-provided React runtime. */
export type ReactApi = typeof ReactNamespace

/** Workbench tabs; the conversation is the home tab. */
type TabId = 'chat' | 'jobs' | 'engines' | 'catalog'

/** Translator bound to the plugin namespace. */
export type Translate = (key: string, params?: Record<string, unknown>) => string

/** Dependencies the workbench needs from the plugin half. */
export interface WorkbenchDeps {
  fetchImpl: FetchLike
  t: Translate
}

const SELECTOR_KINDS: ReadonlySet<JobKind> = new Set<JobKind>([
  'function',
  'decompile',
  'search',
  'instructions',
])

const DONE_STATES = new Set(['succeeded', 'failed', 'canceled'])

/** Inline style helper for the few properties classes cannot express. */
const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}

/**
 * Build the workbench component.
 *
 * @param React - host React runtime.
 * @param deps - fetch and translator.
 * @returns the component registered as the Plugins tab body.
 */
export function createWorkbench(React: ReactApi, deps: WorkbenchDeps): FC {
  const h = React.createElement
  const tr: Translate = (key, params) => {
    const template = deps.t(key)
    if (params === undefined) return template
    return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
      params[name] === undefined ? `{${name}}` : String(params[name]),
    )
  }

  function Card(props: {
    title: string
    hint?: string
    actions?: ReactNode
    children?: ReactNode
  }): ReactElement {
    return h(
      'section',
      { className: 'drea-card' },
      h(
        'div',
        { className: 'drea-card-head' },
        h(
          'div',
          null,
          h('h2', { className: 'drea-card-title' }, props.title),
          props.hint === undefined ? null : h('p', { className: 'drea-hint' }, props.hint),
        ),
        props.actions ?? null,
      ),
      props.children,
    )
  }

  function Pill(props: { tone: 'ok' | 'warn' | 'err' | 'idle'; label: string }): ReactElement {
    return h(
      'span',
      { className: 'drea-pill' },
      h('span', { className: `drea-dot ${props.tone}` }),
      props.label,
    )
  }

  function EngineRow(props: {
    label: string
    ok: boolean
    detail: string
    path: string
  }): ReactElement {
    return h(
      'div',
      { className: 'drea-engine' },
      h(
        'div',
        { style: { minWidth: 0 } },
        h(
          'div',
          { className: 'drea-engine-name' },
          h('span', { className: `drea-dot ${props.ok ? 'ok' : 'err'}` }),
          props.label,
        ),
        h('div', { className: 'drea-engine-path' }, props.path),
      ),
      h(
        'span',
        { className: 'drea-hint', style: { whiteSpace: 'nowrap' } },
        props.ok ? props.detail : tr('engine.missing'),
      ),
    )
  }

  function Engines(props: {
    status: StatusSnapshot | null
    onRefresh: () => void
    onRestart: () => void
    restarting: boolean
  }): ReactElement {
    const runtime = props.status?.runtime
    return h(
      Card,
      {
        title: tr('engine.title'),
        actions: h(
          'div',
          { className: 'drea-toolbar' },
          h(
            'button',
            { type: 'button', className: 'drea-btn', onClick: props.onRestart, disabled: props.restarting },
            tr('engine.restart'),
          ),
          h(
            'button',
            { type: 'button', className: 'drea-btn', onClick: props.onRefresh },
            tr('engine.recheck'),
          ),
        ),
      },
      runtime === undefined || runtime === null
        ? h('p', { className: 'drea-empty' }, '—')
        : h(
            'div',
            null,
            h(EngineRow, {
              label: tr('engine.node'),
              ok: runtime.nodeCompatible,
              detail: `${runtime.nodeVersion ?? '—'}`,
              path: runtime.nodePath,
            }),
            h(EngineRow, {
              label: tr('engine.rea'),
              ok: runtime.reaInstalled && runtime.reaSupported,
              detail:
                runtime.reaVersion === undefined
                  ? '—'
                  : runtime.reaSupported
                    ? runtime.reaVersion
                    : `${runtime.reaVersion} (${tr('engine.unsupported')})`,
              path: runtime.reaScript,
            }),
            h(EngineRow, {
              label: tr('engine.ghidra'),
              ok: runtime.ghidraPresent,
              detail: `${runtime.ghidraVersion ?? '—'}`,
              path: runtime.ghidraPath,
            }),
            h(EngineRow, {
              label: tr('engine.java'),
              ok: runtime.javaPresent,
              detail: `${runtime.javaVersion ?? '—'}`,
              path: runtime.javaPath,
            }),
          ),
    )
  }

  function Analyzer(): ReactElement {
    const [messages, setMessages] = React.useState<Array<{ role: 'user' | 'assistant'; text: string }>>([])
    const [input, setInput] = React.useState('')
    const [sending, setSending] = React.useState(false)
    const [planOnly, setPlanOnly] = React.useState(false)
    const [notes, setNotes] = React.useState<string[]>([])
    const [target, setTarget] = React.useState('')
    const [kind, setKind] = React.useState<JobKind>('analyze')
    const [selector, setSelector] = React.useState('')
    const [provider, setProvider] = React.useState('')
    const [job, setJob] = React.useState<JobView | null>(null)
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const abortRef = React.useRef<AbortController | null>(null)

    const kindLabel = (value: JobKind): string => tr(`analyze.kinds.${value}`)
    const needsSelector = SELECTOR_KINDS.has(kind)

    async function annotate(text: string): Promise<void> {
      try {
        const response = await chat(deps.fetchImpl, {
          mode: 'annotate',
          message: 'annotate',
          resultText: text,
        })
        setNotes(response.notes ?? [])
      } catch {
        setNotes([])
      }
    }

    async function runJob(request: JobRequest): Promise<void> {
      const controller = new AbortController()
      abortRef.current = controller
      setBusy(true)
      setError(null)
      setJob(null)
      try {
        const created = await startJob(deps.fetchImpl, request)
        setJob(created)
        const finished = await waitForJob(deps.fetchImpl, created.id, { signal: controller.signal })
        setJob(finished)
        if (finished.result !== undefined && finished.result.text !== '') {
          void annotate(finished.result.text)
        }
      } catch (caught) {
        if (!(caught instanceof ApiError && caught.code === 'CANCELED')) {
          setError(tr('errors.requestFailed', { message: messageOf(caught) }))
        }
      } finally {
        abortRef.current = null
        setBusy(false)
      }
    }

    function requestFromFields(): JobRequest | null {
      const trimmed = target.trim()
      if (kind !== 'doctor' && trimmed === '') {
        setError(tr('analyze.targetRequired'))
        return null
      }
      if (needsSelector && selector.trim() === '') {
        setError(tr('analyze.selectorRequired'))
        return null
      }
      const request: JobRequest = { kind }
      if (kind !== 'doctor') request.target = trimmed
      if (needsSelector) request.selector = selector.trim()
      if (provider.trim() !== '') request.provider = provider.trim()
      return request
    }

    async function send(): Promise<void> {
      const text = input.trim()
      if (text === '' || sending || busy) return
      setInput('')
      setSending(true)
      setError(null)
      setMessages(previous => [...previous, { role: 'user', text }])
      try {
        const history = messages.slice(-12)
        const previousResult =
          job === null
            ? null
            : {
                kind: job.kind,
                state: job.state,
                ...(job.result?.text === undefined ? {} : { text: job.result.text }),
                ...(job.durationMs === undefined ? {} : { durationMs: job.durationMs }),
              }
        const response = await chat(deps.fetchImpl, {
          message: text,
          history,
          lastResult: previousResult,
        })
        setMessages(previous => [
          ...previous,
          { role: 'assistant', text: response.reply === '' ? tr('chat.noReply') : response.reply },
        ])
        const op = response.ops[0]
        if (op !== undefined) {
          const nextTarget = op.target ?? target
          setKind(op.kind)
          setTarget(nextTarget)
          if (op.selector !== undefined) setSelector(op.selector)
          if (op.provider !== undefined) setProvider(op.provider)
          if (planOnly) {
            setMessages(previous => [
              ...previous,
              {
                role: 'assistant',
                text: tr('menu.planPreview', {
                  kind: kindLabel(op.kind),
                  target: nextTarget,
                  selector: op.selector ?? '—',
                }),
              },
            ])
            return
          }
          const request: JobRequest = { kind: op.kind }
          if (op.kind !== 'doctor') request.target = nextTarget
          if (SELECTOR_KINDS.has(op.kind) && (op.selector ?? selector).trim() !== '') {
            request.selector = op.selector ?? selector
          }
          const nextProvider = op.provider ?? provider
          if (nextProvider.trim() !== '') request.provider = nextProvider.trim()
          await runJob(request)
        }
      } catch (caught) {
        setMessages(previous => [
          ...previous,
          {
            role: 'assistant',
            text: tr('chat.error', { message: messageOf(caught) }),
          },
        ])
      } finally {
        setSending(false)
      }
    }

    function stop(): void {
      abortRef.current?.abort()
      const current = job
      if (current !== null && !isFinished(current)) {
        void cancelJob(deps.fetchImpl, current.id)
          .then(done => setJob(done))
          .catch(() => {})
      }
      setSending(false)
    }

    const result = job?.result
    const active = busy || sending
    const slashOpen = input.startsWith('/') && !input.includes(' ')
    const slashItems: Array<{ id: string; label: string; desc: string; apply: () => void }> = [
      { id: 'file', label: tr('menu.file'), desc: tr('menu.fileDesc'), apply: () => setInput('分析文件 ') },
      { id: 'goal', label: tr('menu.goal'), desc: tr('menu.goalDesc'), apply: () => setInput('目标：') },
      {
        id: 'plan',
        label: tr('menu.plan'),
        desc: tr('menu.planDesc'),
        apply: () => {
          setPlanOnly(value => !value)
          setInput('')
        },
      },
      ...(['analyze', 'function', 'decompile', 'search', 'instructions'] as JobKind[]).map(value => ({
        id: value,
        label: kindLabel(value),
        desc: tr('menu.toolDesc'),
        apply: () => setInput(`/${value} `),
      })),
    ]
    return h(
      'div',
      { className: 'drea-chat-layout' },
      h(
        'div',
        { className: 'drea-chat-main' },
        h(
          Card,
          {
            title: tr('chat.title'),
            hint: tr('chat.hint'),
            actions: h(
              'span',
              { className: 'drea-hint' },
              sending ? tr('chat.thinking') : busy ? tr('analyze.running') : '',
            ),
          },
          h(
            'div',
            { className: 'drea-chat-top' },
            h(
              'div',
              { className: 'drea-controls' },
              h('input', {
                className: 'drea-input',
                value: target,
                placeholder: tr('analyze.targetPlaceholder'),
                onChange: (event: { target: { value: string } }) => setTarget(event.target.value),
              }),
              h(
                'select',
                {
                  className: 'drea-select',
                  value: kind,
                  onChange: (event: { target: { value: string } }) =>
                    setKind(event.target.value as JobKind),
                },
                ...JOB_KINDS.map(value => h('option', { key: value, value }, kindLabel(value))),
              ),
              needsSelector
                ? h('input', {
                    className: 'drea-input',
                    value: selector,
                    placeholder: tr('analyze.selectorPlaceholder'),
                    onChange: (event: { target: { value: string } }) => setSelector(event.target.value),
                  })
                : null,
              h('input', {
                className: 'drea-input',
                value: provider,
                placeholder: 'ghidra',
                onChange: (event: { target: { value: string } }) => setProvider(event.target.value),
              }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'drea-btn drea-btn-primary',
                  onClick: () => {
                    const request = requestFromFields()
                    if (request !== null) void runJob(request)
                  },
                  disabled: busy,
                },
                tr('analyze.run'),
              ),
            ),
          ),
          h(
            'div',
            { className: 'drea-chat-log' },
            messages.length === 0
              ? h(
                  'div',
                  { className: 'drea-chat-empty' },
                  h('p', null, tr('chat.empty')),
                  h(
                    'div',
                    { className: 'drea-examples' },
                    ...chatExamples(tr).map(example =>
                      h(
                        'button',
                        {
                          key: example,
                          type: 'button',
                          className: 'drea-chip',
                          onClick: () => setInput(example),
                        },
                        example,
                      ),
                    ),
                  ),
                )
              : h(
                  'div',
                  { className: 'drea-messages' },
                  ...messages.map((message, index) =>
                    h(
                      'div',
                      {
                        key: `${index}-${message.role}`,
                        className: message.role === 'user' ? 'drea-msg is-user' : 'drea-msg is-assistant',
                      },
                      h('div', { className: 'drea-msg-role' }, message.role === 'user' ? tr('chat.you') : tr('chat.assistant')),
                      h('div', { className: 'drea-msg-text' }, message.text),
                    ),
                  ),
                ),
          ),
          job === null
            ? null
            : h(
                'div',
                { className: 'drea-task' },
                h(
                  'div',
                  { className: 'drea-task-head' },
                  h('span', { className: `drea-dot ${job.state === 'succeeded' ? 'ok' : job.state === 'failed' ? 'err' : 'warn'}` }),
                  h('span', { className: 'drea-task-title' }, `${job.kind} · ${tr(`analyze.states.${job.state}`)}`),
                  job.durationMs === undefined
                    ? null
                    : h('span', { className: 'drea-hint' }, tr('analyze.duration', { duration: formatDuration(job.durationMs) })),
                  !isFinished(job)
                    ? h('button', { type: 'button', className: 'drea-btn', onClick: stop }, tr('analyze.cancel'))
                    : null,
                ),
                job.error !== undefined
                  ? h('p', { className: 'drea-error' }, `${job.error.code}: ${job.error.message}`)
                  : result === undefined
                    ? h('p', { className: 'drea-empty' }, tr('analyze.running'))
                    : h('pre', { className: 'drea-pre' }, result.text === '' ? tr('analyze.empty') : result.text),
                result?.truncated === true
                  ? h('p', { className: 'drea-hint' }, tr('analyze.truncated', { chars: result.text.length }))
                  : null,
              ),
          error === null ? null : h('p', { className: 'drea-error' }, error),
          h(
            'div',
            { className: 'drea-composer' },
            slashOpen
              ? h(
                  'div',
                  { className: 'drea-slash' },
                  ...slashItems.map(item =>
                    h(
                      'button',
                      {
                        key: item.id,
                        type: 'button',
                        className: 'drea-slash-item',
                        onMouseDown: (event: { preventDefault: () => void }) => {
                          event.preventDefault()
                          item.apply()
                        },
                      },
                      h('span', { className: 'drea-slash-label' }, item.label),
                      h('span', { className: 'drea-slash-desc' }, item.desc),
                    ),
                  ),
                )
              : null,
            h('textarea', {
              className: 'drea-input drea-composer-input',
              value: input,
              rows: 2,
              placeholder: tr('chat.placeholder'),
              onChange: (event: { target: { value: string } }) => setInput(event.target.value),
              onKeyDown: (event: { key: string; shiftKey: boolean; preventDefault: () => void }) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send()
                }
              },
            }),
            h(
              'div',
              { className: 'drea-composer-actions' },
              h(
                'div',
                { className: 'drea-toolbar' },
                h('span', { className: 'drea-hint' }, tr('chat.keys')),
                h(
                  'button',
                  {
                    type: 'button',
                    className: planOnly ? 'drea-btn is-active' : 'drea-btn',
                    onClick: () => setPlanOnly(value => !value),
                  },
                  tr('menu.plan'),
                ),
              ),
              active
                ? h('button', { type: 'button', className: 'drea-btn', onClick: stop }, tr('analyze.cancel'))
                : h(
                    'button',
                    {
                      type: 'button',
                      className: 'drea-btn drea-btn-primary',
                      onClick: () => void send(),
                      disabled: input.trim() === '',
                    },
                    tr('chat.send'),
                  ),
            ),
          ),
        ),
      ),
      h(
        'div',
        { className: 'drea-chat-side' },
        h(
          Card,
          { title: tr('notes.title'), hint: tr('notes.hint') },
          notes.length === 0
            ? h('p', { className: 'drea-empty' }, tr('notes.empty'))
            : h(
                'ul',
                { className: 'drea-notes' },
                ...notes.map((note, index) => h('li', { key: `${index}-${note.slice(0, 12)}` }, note)),
              ),
        ),
      ),
    )
  }

  function Catalog(props: { catalog: CatalogView | null }): ReactElement {
    const [filter, setFilter] = React.useState('')
    const families = props.catalog?.families ?? []
    const tools = families.flatMap(family => family.tools)
    const needle = filter.trim().toLowerCase()
    const visible = needle === ''
      ? tools
      : tools.filter(
          tool =>
            tool.name.toLowerCase().includes(needle) ||
            toolSummary(tool.name, tool.summary).toLowerCase().includes(needle),
        )
    return h(
      Card,
      {
        title: tr('catalog.title'),
        hint: tr('catalog.families', { count: families.length }),
        actions: h('input', {
          className: 'drea-input drea-search',
          value: filter,
          placeholder: tr('catalog.search'),
          onChange: (event: { target: { value: string } }) => setFilter(event.target.value),
          style: { maxWidth: 220 },
        }),
      },
      h('p', { className: 'drea-hint' }, tr('catalog.callable')),
      visible.length === 0
        ? h('p', { className: 'drea-empty' }, tr('catalog.empty'))
        : h(
            'div',
            { className: 'drea-list' },
            ...visible.map(tool =>
              h(
                'div',
                { className: 'drea-tool', key: tool.name },
                h('span', { className: 'drea-tool-name' }, tool.name),
                h('span', { className: 'drea-tool-desc' }, toolSummary(tool.name, tool.summary)),
              ),
            ),
          ),
    )
  }

  function Diagnostics(props: { jobs: JobView[]; onRefresh: () => void }): ReactElement {
    const recent = props.jobs.slice(0, 8)
    return h(
      Card,
      {
        title: tr('diagnostics.title'),
        hint: tr('errors.title'),
        actions: h(
          'button',
          { type: 'button', className: 'drea-btn', onClick: props.onRefresh },
          tr('diagnostics.refresh'),
        ),
      },
      recent.length === 0
        ? h('p', { className: 'drea-empty' }, tr('diagnostics.empty'))
        : h(
            'div',
            { className: 'drea-list' },
            ...recent.map(job =>
              h(
                'div',
                { className: 'drea-tool', key: job.id },
                h('span', { className: 'drea-tool-name' }, `${job.kind} · ${tr(`analyze.states.${job.state}`)}`),
                h(
                  'span',
                  { className: 'drea-tool-desc' },
                  [
                    job.error === undefined ? '' : `${job.error.code}: ${job.error.message}`,
                    job.durationMs === undefined
                      ? ''
                      : tr('analyze.duration', { duration: formatDuration(job.durationMs) }),
                  ]
                    .filter(part => part !== '')
                    .join(' · '),
                ),
              ),
            ),
          ),
    )
  }

  function Workbench(): ReactElement {
    const [status, setStatus] = React.useState<StatusSnapshot | null>(null)
    const [catalog, setCatalog] = React.useState<CatalogView | null>(null)
    const [jobs, setJobs] = React.useState<JobView[]>([])
    const [error, setError] = React.useState<string | null>(null)
    const [tab, setTab] = React.useState<TabId>('chat')
    const [loading, setLoading] = React.useState(false)
    const [restarting, setRestarting] = React.useState(false)

    const load = React.useCallback(async (force = false): Promise<void> => {
      setLoading(true)
      setError(null)
      try {
        const [nextStatus, nextCatalog, nextJobs] = await Promise.all([
          getStatus(deps.fetchImpl, force),
          getCatalog(deps.fetchImpl),
          listJobs(deps.fetchImpl),
        ])
        setStatus(nextStatus)
        setCatalog(nextCatalog)
        setJobs(Array.isArray(nextJobs) ? nextJobs : [])
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      } finally {
        setLoading(false)
      }
    }, [])

    React.useEffect(() => {
      void load(false)
    }, [load])

    const restart = React.useCallback(async (): Promise<void> => {
      setRestarting(true)
      try {
        await restartServer(deps.fetchImpl)
        // The stdio client reconnects in the background; poll until it is up
        // (or give up) so the page does not show a stale "disconnected".
        for (let attempt = 0; attempt < 6; attempt += 1) {
          await new Promise<void>(resolve => setTimeout(resolve, 1500))
          const next = await getStatus(deps.fetchImpl, true)
          if (next.mcp.connected) break
        }
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      } finally {
        setRestarting(false)
      }
      await load(true)
    }, [load])

    const mismatch = status !== null && status.contractVersion !== CONTRACT_VERSION
    const mcp = status?.mcp
    const tabs: ReadonlyArray<{ id: TabId; label: string }> = [
      { id: 'chat', label: tr('tabs.chat') },
      { id: 'jobs', label: tr('tabs.jobs') },
      { id: 'engines', label: tr('tabs.engines') },
      { id: 'catalog', label: tr('tabs.catalog') },
    ]
    return h(
      'div',
      { className: 'drea-root' },
      h(
        'header',
        { className: 'drea-header' },
        h(
          'div',
          null,
          h('h1', { className: 'drea-title' }, tr('tab.label')),
          h('p', { className: 'drea-sub' }, tr('meta.description')),
        ),
        h(
          'div',
          { className: 'drea-toolbar' },
          h(
            Pill,
            {
              tone: mcp?.connected === true ? 'ok' : status === null ? 'idle' : 'warn',
              label: mcp?.connected === true ? tr('status.connected') : tr('status.disconnected'),
            },
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'drea-btn',
              onClick: () => void load(true),
              disabled: loading,
            },
            tr('status.refresh'),
          ),
        ),
      ),
      h(
        'div',
        { className: 'drea-tabs', role: 'tablist' },
        ...tabs.map(item =>
          h(
            'button',
            {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === item.id ? 'true' : 'false',
              className: tab === item.id ? 'drea-tab is-active' : 'drea-tab',
              onClick: () => setTab(item.id),
            },
            item.label,
          ),
        ),
      ),
      error === null ? null : h('p', { className: 'drea-error' }, error),
      mismatch
        ? h(
            'p',
            { className: 'drea-error' },
            tr('status.contractMismatch', {
              page: CONTRACT_VERSION,
              host: status?.contractVersion ?? '?',
            }),
          )
        : null,
      tab === 'chat'
        ? h(Analyzer)
        : tab === 'jobs'
          ? h(Diagnostics, { jobs, onRefresh: () => void load(true) })
          : tab === 'engines'
            ? h(Engines, {
                status,
                onRefresh: () => void load(true),
                onRestart: () => void restart(),
                restarting,
              })
            : h(Catalog, { catalog }),
      h('span', { style: visuallyHidden }, 'dsh-rea'),
    )
  }

  return Workbench
}

function chatExamples(t: (key: string) => string): string[] {
  return [t('chat.example1'), t('chat.example2'), t('chat.example3')]
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Whether a job state is terminal (re-exported for the UI tests). */
export function isFinalState(state: JobView['state']): boolean {
  return DONE_STATES.has(state)
}



