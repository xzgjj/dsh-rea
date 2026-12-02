import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import * as React from 'react'

import { createWorkbench } from './components.js'

const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({}) })

const translate = (key: string): string => key

describe('workbench render', () => {
  it('renders the empty workbench without throwing', () => {
    const Workbench = createWorkbench(React as never, {
      fetchImpl: fetchImpl as never,
      t: translate,
    })
    const html = renderToStaticMarkup(createElement(Workbench))
    expect(html).toContain('drea-root')
    expect(html).toContain('drea-tabs')
    expect(html).toContain('tabs.chat')
    expect(html).toContain('tab.label')
    expect(html).toContain('chat.welcomeTitle')
    expect(html).toContain('chat.empty')
    // v8.1: two-column chat with the settings rail on the right.
    expect(html).toContain('drea-chat-stack')
    expect(html).toContain('drea-chat-main')
    expect(html).toContain('drea-controls')
    expect(html).toContain('drea-composer')
    expect(html).toContain('drea-run-footer')
    expect(html).toContain('drea-run-summary')
    expect(html).toContain('drea-controls-run')
    expect(html).not.toContain('drea-clear')
    expect(html).toContain('analyze.settings')
    expect(html).toContain('analyze.engineAuto')
    expect(html).toContain('<option value="ghidra">GHIDRA</option>')
  })
})
