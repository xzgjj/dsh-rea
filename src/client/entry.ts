/** dsh-rea client entry: sidebar entry + full-page workbench. */
import { createWorkbench, type ReactApi } from './components.js'
import { EN_FLAT, ZH_FLAT } from './locale.js'
import { WORKBENCH_CSS } from './styles.js'
import type { FetchLike } from './api.js'

/** The loader contract the host page exposes to client modules. */
export interface ClientLoader {
  load(definition: {
    id: string
    factory(require: (id: string) => unknown): unknown
  }): void
}

/** Host services and browser primitives the client half uses. */
export interface ClientInstallOptions {
  document?: Pick<Document, 'createElement' | 'head'>
  fetchImpl?: FetchLike
}

interface ClientContext {
  slots: {
    inject(key: string, callback: () => () => void): () => void
    register(options: Record<string, unknown>, component: unknown): () => void
  }
  locale: {
    /** Host locale service; the 3-argument form is the documented one. */
    register(namespace: string, lang: string, dict: Record<string, string>): () => void
    bind(namespace: string): (key: string, params?: Record<string, unknown>) => string
  }
  effect?(callback: () => () => void): () => void
}

const NAMESPACE = 'dsh-rea-studio'
const PANEL_ID = 'rea-workbench'

/**
 * Register the client plugin with a loader.
 *
 * The plugin mirrors the sidebar-entry contract of other workbench plugins
 * (for example dsh-media-desk): a `sidebar.panellist` row selects the
 * `main` panel with the same id, so clicking the left-rail entry opens the
 * full-page workbench.
 *
 * @param loader - the page's module loader.
 * @param options - browser primitives (injectable for tests).
 */
export function install(loader: ClientLoader, options: ClientInstallOptions = {}): void {
  loader.load({
    id: NAMESPACE,
    factory(require) {
      const React = require('react') as ReactApi
      return {
        inject: ['slots', 'locale'],
        apply(ctx: ClientContext): void {
          // A fresh namespace per apply keeps HMR re-mounts working: the old
          // fiber's namespace may be disposed, and re-registering the same one
          // throws, which used to abort apply and hide the entry.
          const namespace = `${NAMESPACE}-${Math.random().toString(36).slice(2, 8)}`
          // One language per call, matching the locale service documented
          // signature (`dsh-better-sidebar` uses the same form).
          const localeDisposers: Array<() => void> = [
            ctx.locale.register(namespace, 'zh', ZH_FLAT),
            ctx.locale.register(namespace, 'en', EN_FLAT),
          ]
          const t = ctx.locale.bind(namespace)

          const documentRef = options.document ?? globalThis.document
          const style = documentRef.createElement('style') as HTMLStyleElement & { dataset: Record<string, string> }
          style.dataset.dshRea = ''
          style.textContent = WORKBENCH_CSS
          documentRef.head.append(style)

          const effect: (callback: () => () => void) => () => void =
            ctx.effect ?? (callback => callback())
          effect(() => () => {
            style.remove()
            for (const dispose of localeDisposers) {
              try {
                dispose()
              } catch {
                /* already disposed */
              }
            }
          })

          const fetchImpl = options.fetchImpl ?? (globalThis.fetch.bind(globalThis) as FetchLike)
          const Workbench = createWorkbench(React, { fetchImpl, t })

          function SidebarIcon(props: { size?: number }): unknown {
            const size = props.size ?? 16
            return React.createElement(
              'svg',
              { viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': true },
              React.createElement('rect', { width: 64, height: 64, rx: 14, fill: '#0B1B2B' }),
              React.createElement('path', {
                d: 'M18 22l-4 10 4 10',
                fill: 'none',
                stroke: '#8AB4F8',
                strokeWidth: 3,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }),
              React.createElement('path', {
                d: 'M46 22l4 10-4 10',
                fill: 'none',
                stroke: '#8AB4F8',
                strokeWidth: 3,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }),
              React.createElement('circle', {
                cx: 32,
                cy: 27,
                r: 7.5,
                fill: 'none',
                stroke: '#FFFFFF',
                strokeWidth: 3,
              }),
              React.createElement('path', {
                d: 'M37.5 32.5L43 38',
                stroke: '#FFFFFF',
                strokeWidth: 3,
                strokeLinecap: 'round',
              }),
            )
          }

          // Live enable/disable: the Host half can be toggled without reloading
          // the page. Poll its status; unregister the entry while it is gone
          // and register it again when it comes back. (A bundle that was never
          // loaded at page boot still needs one page refresh — DSH's client
          // module graph is fixed at load time.)
          let disposers: Array<() => void> = []
          const mount = (): void => {
            if (disposers.length > 0) return
            disposers = [
              ctx.slots.inject('main', () =>
                ctx.slots.register({ name: 'main', key: PANEL_ID }, Workbench),
              ),
              ctx.slots.inject('sidebar.panellist', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.panellist',
                    id: PANEL_ID,
                    order: 6,
                    // The label resolves through the bound translator, so the
                    // row follows the host language without a `locale` field
                    // (same shape as dsh-media-desk's entry).
                    label: () => t('tab.label'),
                  },
                  SidebarIcon,
                ),
              ),
            ]
          }
          const unmount = (): void => {
            if (disposers.length === 0) return
            for (const disposeSlot of disposers) {
              try {
                disposeSlot()
              } catch {
                /* already gone */
              }
            }
            disposers = []
          }

          mount()
          effect(() => () => unmount())

          const check = (): void => {
            fetchImpl('/rea/api/status')
              .then(response => {
                if (response.ok) mount()
                else unmount()
              })
              .catch(() => unmount())
          }
          const timer = setInterval(check, 3000)
          ;(timer as unknown as { unref?: () => void }).unref?.()
          effect(() => () => clearInterval(timer))
        },
      }
    },
  })
}

declare global {
  interface Window {
    __ModuleLoader__?: ClientLoader
  }
}

if (typeof window !== 'undefined' && window.__ModuleLoader__ !== undefined) {
  install(window.__ModuleLoader__)
}


