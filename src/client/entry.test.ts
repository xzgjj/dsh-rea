import { describe, expect, it, vi } from 'vitest'

import { install, type ClientLoader } from './entry.js'

const fakeReact = {
  createElement: () => null,
  useState: () => [null, () => {}],
  useEffect: () => {},
  useCallback: (callback: unknown) => callback,
  useRef: () => ({ current: null }),
}

function fakeContext() {
  const register = vi.fn(() => () => {})
  const inject = vi.fn((_key: string, callback: () => () => void) => {
    callback()
    return () => {}
  })
  return {
    register,
    inject,
    ctx: {
      locale: {
        register: vi.fn(() => () => {}),
        bind: () => (key: string) => key,
      },
      slots: { register, inject },
      effect: vi.fn((callback: () => () => void) => callback()),
    },
  }
}

function fakeDocument() {
  const style = { dataset: {} as Record<string, string>, textContent: '', remove: vi.fn() }
  return {
    style,
    document: {
      createElement: vi.fn(() => style),
      head: { append: vi.fn() },
    },
  }
}

function loadPlugin(document: ReturnType<typeof fakeDocument>['document']) {
  let definition: { id: string; factory: (require: (id: string) => unknown) => unknown } | undefined
  const loader: ClientLoader = {
    load: value => {
      definition = value
    },
  }
  install(loader, {
    document: document as never,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }),
  })
  expect(definition?.id).toBe('dsh-rea-studio')
  return definition?.factory(() => fakeReact) as {
    inject: string[]
    apply(ctx: unknown): void
  }
}

describe('client install', () => {
  it('registers the sidebar entry and the main panel', () => {
    const { document } = fakeDocument()
    const plugin = loadPlugin(document)
    expect(plugin.inject).toEqual(['slots', 'locale'])

    const { ctx, register, inject } = fakeContext()
    plugin.apply(ctx)

    // One namespace, both languages registered separately.
    expect(ctx.locale.register).toHaveBeenCalledTimes(2)
    const localeCalls = (ctx.locale.register as unknown as { mock: { calls: Array<[string, string, unknown]> } })
      .mock.calls
    const namespace = localeCalls[0]?.[0]
    expect(namespace).toMatch(/^dsh-rea-studio-/)
    expect(localeCalls.map(call => call[1])).toEqual(['zh', 'en'])
    expect(localeCalls[0]?.[2]).toEqual(expect.any(Object))
    expect(document.head.append).toHaveBeenCalledTimes(1)
    expect(inject.mock.calls.map(call => call[0])).toEqual(['main', 'sidebar.panellist'])
    expect(register).toHaveBeenCalledTimes(2)

    const calls = register.mock.calls as unknown as Array<[Record<string, unknown>]>
    const main = calls[0]?.[0] ?? {}
    const panel = calls[1]?.[0] ?? {}
    expect(main).toMatchObject({ name: 'main', key: 'rea-workbench' })
    expect(panel).toMatchObject({ name: 'sidebar.panellist', id: 'rea-workbench', order: 6 })
    // Live label: no static `locale` field, matching dsh-media-desk.
    expect(panel.locale).toBeUndefined()
    expect(typeof (panel.label as () => string)()).toBe('string')
  })

  it('never replaces a shipped slot key', () => {
    const { document } = fakeDocument()
    const plugin = loadPlugin(document)
    const { ctx, register } = fakeContext()
    plugin.apply(ctx)
    const calls = register.mock.calls as unknown as Array<[Record<string, unknown>]>
    expect(calls.map(call => call[0]?.key ?? call[0]?.id)).toEqual(['rea-workbench', 'rea-workbench'])
  })
})
