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

describe('client install', () => {
  it('registers the workbench tab and both locales', () => {
    let definition: { id: string; factory: (require: (id: string) => unknown) => unknown } | undefined
    const loader: ClientLoader = {
      load: value => {
        definition = value
      },
    }
    const { document, style } = fakeDocument()
    install(loader, { document: document as never, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }) })

    expect(definition?.id).toBe('dsh-rea')
    const plugin = definition?.factory(() => fakeReact) as {
      inject: string[]
      apply(ctx: unknown): void
    }
    expect(plugin.inject).toEqual(['slots', 'locale'])

    const { ctx, register } = fakeContext()
    plugin.apply(ctx)

    expect(ctx.locale.register).toHaveBeenCalledWith('dsh-rea', expect.objectContaining({ en: expect.any(Object), zh: expect.any(Object) }))
    expect(document.head.append).toHaveBeenCalledTimes(1)
    expect(register).toHaveBeenCalledTimes(1)
    const [options] = register.mock.calls[0] as unknown as [Record<string, unknown>]
    expect(options).toMatchObject({ name: 'plugins.tab', id: 'rea-workbench', order: 20 })
    expect(typeof (options.label as () => string)()).toBe('string')
    expect(style.dataset.dshRea).toBe('')
  })
})
