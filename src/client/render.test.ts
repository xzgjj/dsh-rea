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
    expect(html).toContain('drea-grid')
    expect(html).toContain('tab.label')
    expect(html).toContain('analyze.title')
    expect(html).toContain('catalog.title')
    expect(html).toContain('analyze.intentPlaceholder')
  expect(html).toContain('catalog.collapsedHint')
  })
})
