/** dsh-rea client entry: registers the workbench tab of the Plugins page. */
import { createWorkbench, type ReactApi } from './components.js'
import { EN, ZH } from './locale.js'
import { WORKBENCH_CSS } from './styles.js'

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

interface ModuleLoader {
  load(definition: {
    id: string
    factory(require: (id: string) => unknown): unknown
  }): void
}

declare global {
  interface Window {
    __ModuleLoader__: ModuleLoader
  }
}

const NAMESPACE = 'dsh-rea'
const TAB_ID = 'rea-workbench'

window.__ModuleLoader__.load({
  id: NAMESPACE,
  factory(require) {
    const React = require('react') as ReactApi
    return {
      inject: ['slots', 'locale'],
      apply(ctx: ClientContext): void {
        ctx.locale.register(NAMESPACE, { en: EN, zh: ZH })
        const t = ctx.locale.bind(NAMESPACE)

        const style = document.createElement('style')
        style.dataset.dshRea = ''
        style.textContent = WORKBENCH_CSS
        document.head.append(style)
        ctx.effect?.(() => () => style.remove())

        const Workbench = createWorkbench(React, {
          fetchImpl: globalThis.fetch.bind(globalThis),
          t,
        })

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
