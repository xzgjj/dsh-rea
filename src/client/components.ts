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
import { parseIntent } from './intent.js'
import { CONTRACT_VERSION } from '../shared/contract.js'
import { toolSummary } from './tool-locale.js'

/** The host-provided React runtime. */
export type ReactApi = typeof ReactNamespace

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

  function Stat(props: { label: string; value: string }): ReactElement {
    return h(
      'div',
      { className: 'drea-stat' },
      h('div', { className: 'drea-stat-k' }, props.label),
      h('div', { className: 'drea-stat-v' }, props.value),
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
    const [intent, setIntent] = React.useState('')
    const [target, setTarget] = React.useState('')
    const [kind, setKind] = React.useState<JobKind>('analyze')
    const [selector, setSelector] = React.useState('')
    const [provider, setProvider] = React.useState('')
    const [job, setJob] = React.useState<JobView | null>(null)
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const abortRef = React.useRef<AbortController | null>(null)

    const needsTarget = kind !== 'doctor'
    const needsSelector = SELECTOR_KINDS.has(kind)
    const canRun =
      !busy &&
      (!needsTarget || target.trim() !== '') &&
      (!needsSelector || selector.trim() !== '')

    const kindLabel = (value: JobKind): string => tr(`analyze.kinds.${value}`)

    async function run(): Promise<void> {
      // The task starts first; the target/operation are filled from the intent
      // when they are still empty, so the user does not have to press a
      // separate "recognize" button.
      let nextTarget = target
      let nextKind = kind
      if (intent.trim() !== '') {
        const draft = parseIntent(intent)
        if (nextTarget.trim() === '' && draft.target !== undefined) {
          nextTarget = draft.target
          setTarget(draft.target)
        }
        if (draft.kind !== undefined && nextTarget.trim() !== '') nextKind = draft.kind
      }
      if (nextKind !== kind) {
        setKind(nextKind)
        if (SELECTOR_KINDS.has(nextKind) && selector.trim() === '') {
          setError(tr('analyze.selectorRequired'))
          return
        }
      }
      const controller = new AbortController()
      abortRef.current = controller
      setBusy(true)
      setError(null)
      setJob(null)
      const request: JobRequest = { kind: nextKind }
      if (nextKind !== 'doctor') request.target = nextTarget.trim()
      if (SELECTOR_KINDS.has(nextKind)) request.selector = selector.trim()
      if (provider.trim() !== '') request.provider = provider.trim()
      try {
        const created = await startJob(deps.fetchImpl, request)
        setJob(created)
        const finished = await waitForJob(deps.fetchImpl, created.id, { signal: controller.signal })
        setJob(finished)
      } catch (caught) {
        if (!(caught instanceof ApiError && caught.code === 'CANCELED')) {
          setError(tr('errors.requestFailed', { message: messageOf(caught) }))
        }
      } finally {
        abortRef.current = null
        setBusy(false)
      }
    }

    function cancel(): void {
      const current = job
      abortRef.current?.abort()
      if (current !== null && !isFinished(current)) {
        void cancelJob(deps.fetchImpl, current.id)
          .then(done => setJob(done))
          .catch(() => {})
      }
    }

    const result = job?.result
    return h(
      Card,
      {
        title: tr('analyze.title'),
        hint: tr('analyze.operation'),
        actions: busy
          ? h(
              'button',
              { type: 'button', className: 'drea-btn', onClick: cancel },
              tr('analyze.cancel'),
            )
          : h(
              'button',
              {
                type: 'button',
                className: 'drea-btn drea-btn-primary',
                onClick: () => void run(),
                disabled: !canRun,
              },
              tr('analyze.run'),
            ),
      },
      h(
        'div',
        { className: 'drea-intent' },
        h('textarea', {
          className: 'drea-intent-input',
          value: intent,
          placeholder: tr('analyze.intentPlaceholder'),
          rows: 3,
          onChange: (event: { target: { value: string } }) => setIntent(event.target.value),
        }),
        h('p', { className: 'drea-hint' }, tr('analyze.intentHint')),
      ),
      h(
        'div',
        { className: 'drea-form' },
        h(
          'label',
          { className: 'drea-field' },
          h('span', { className: 'drea-label' }, tr('analyze.target')),
          h('input', {
            className: 'drea-input',
            value: target,
            placeholder: tr('analyze.targetPlaceholder'),
            onChange: (event: { target: { value: string } }) => setTarget(event.target.value),
          }),
        ),
        h(
          'label',
          { className: 'drea-field' },
          h('span', { className: 'drea-label' }, tr('analyze.operation')),
          h(
            'select',
            {
              className: 'drea-select',
              value: kind,
              onChange: (event: { target: { value: string } }) => setKind(event.target.value as JobKind),
            },
            ...JOB_KINDS.map(value => h('option', { key: value, value }, kindLabel(value))),
          ),
        ),
        h(
          'label',
          { className: 'drea-field' },
          h('span', { className: 'drea-label' }, tr('analyze.selector')),
          h('input', {
            className: 'drea-input',
            value: selector,
            placeholder: tr('analyze.selectorPlaceholder'),
            onChange: (event: { target: { value: string } }) => setSelector(event.target.value),
          }),
        ),
        h(
          'label',
          { className: 'drea-field' },
          h('span', { className: 'drea-label' }, tr('analyze.provider')),
          h('input', {
            className: 'drea-input',
            value: provider,
            placeholder: 'ghidra',
            onChange: (event: { target: { value: string } }) => setProvider(event.target.value),
          }),
        ),
      ),
      error === null ? null : h('p', { className: 'drea-error' }, error),
      job === null
        ? h('p', { className: 'drea-empty' }, tr('analyze.empty'))
        : h(
            'div',
            null,
            h(
              'div',
              { className: 'drea-meta' },
              h('span', null, kindLabel(job.kind)),
              h('span', null, tr(`analyze.states.${job.state}`)),
              job.durationMs === undefined
                ? null
                : h('span', null, tr('analyze.duration', { duration: formatDuration(job.durationMs) })),
              result?.provider === undefined ? null : h('span', null, result.provider),
            ),
            job.state === 'canceled'
              ? h('p', { className: 'drea-empty' }, tr('analyze.canceled'))
              : job.error !== undefined
                ? h('p', { className: 'drea-error' }, `${job.error.code}: ${job.error.message}`)
                : result !== undefined
                  ? h('pre', { className: 'drea-pre' }, result.text === '' ? tr('analyze.empty') : result.text)
                  : h('p', { className: 'drea-empty' }, tr('analyze.running')),
            result?.truncated === true
              ? h(
                  'p',
                  { className: 'drea-hint' },
                  tr('analyze.truncated', { chars: result.text.length }),
                )
              : null,
          ),
    )
  }

  function Catalog(props: { catalog: CatalogView | null }): ReactElement {
    const [open, setOpen] = React.useState(true)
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
        actions: h(
          'div',
          { className: 'drea-toolbar' },
          open
            ? h('input', {
                className: 'drea-input drea-search',
                value: filter,
                placeholder: tr('catalog.search'),
                onChange: (event: { target: { value: string } }) => setFilter(event.target.value),
                style: { maxWidth: 180 },
              })
            : null,
          h(
            'button',
            {
              type: 'button',
              className: 'drea-btn',
              onClick: () => setOpen(value => !value),
            },
            open ? tr('catalog.collapse') : tr('catalog.expand', { count: tools.length }),
          ),
        ),
      },
      open
        ? visible.length === 0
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
            )
        : h('p', { className: 'drea-empty' }, tr('catalog.collapsedHint', { count: tools.length })),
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
    const runtime = status?.runtime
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
      h(
        'div',
        { className: 'drea-stats' },
        h(Stat, {
          label: tr('status.title'),
          value: mcp?.connected === true ? tr('status.connected') : tr('status.disconnected'),
        }),
        h(Stat, { label: tr('catalog.title'), value: tr('status.tools', { count: mcp?.toolCount ?? 0 }) }),
        h(Stat, {
          label: tr('engine.rea'),
          value: runtime?.reaVersion === undefined ? '—' : tr('status.reaVersion', { version: runtime.reaVersion }),
        }),
        h(Stat, {
          label: tr('engine.node'),
          value: runtime?.nodeVersion === undefined ? '—' : tr('status.node', { version: runtime.nodeVersion }),
        }),
      ),
      h(
        'div',
        { className: 'drea-grid' },
        h('div', { className: 'drea-stack' }, h(Analyzer)),
        h(
          'div',
          { className: 'drea-stack' },
          h(Diagnostics, { jobs, onRefresh: () => void load(true) }),
          h(Engines, {
            status,
            onRefresh: () => void load(true),
            onRestart: () => void restart(),
            restarting,
          }),
        ),
      ),
      h(Catalog, { catalog }),
      h('span', { style: visuallyHidden }, 'dsh-rea'),
    )
  }

  return Workbench
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Whether a job state is terminal (re-exported for the UI tests). */
export function isFinalState(state: JobView['state']): boolean {
  return DONE_STATES.has(state)
}

