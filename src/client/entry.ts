/** dsh-rea client entry: registers the workbench tab of the Plugins page. */
import { createWorkbench, type ReactApi } from './components.js'
import { EN, ZH } from './locale.js'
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
    register(namespace: string, dicts: Record<string, unknown>): () => void
    bind(namespace: string): (key: string, params?: Record<string, unknown>) => string
  }
  effect?(callback: () => () => void): () => void
}

const NAMESPACE = 'dsh-rea'
const TAB_ID = 'rea-workbench'

/**
 * Register the client plugin with a loader.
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
          ctx.locale.register(NAMESPACE, { en: EN, zh: ZH })
          const t = ctx.locale.bind(NAMESPACE)

          const documentRef = options.document ?? globalThis.document
          const style = documentRef.createElement('style') as HTMLStyleElement & { dataset: Record<string, string> }
          style.dataset.dshRea = ''
          style.textContent = WORKBENCH_CSS
          documentRef.head.append(style)
          ctx.effect?.(() => () => style.remove())

          const fetchImpl = options.fetchImpl ?? (globalThis.fetch.bind(globalThis) as FetchLike)
          const Workbench = createWorkbench(React, { fetchImpl, t })

          ctx.slots.inject('plugins.tab', () =>
            ctx.slots.register(
              {
                name: 'plugins.tab',
                id: TAB_ID,
                order: 20,
                label: () => t('tab.label'),
                locale: NAMESPACE,
                inject: () => ({ t }),
              },
              Workbench,
            ),
          )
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
