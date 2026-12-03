import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import * as React from 'react'

import { createCapabilityPanel } from './components.js'

const translate = (key: string): string => key

const view = {
  formats: [
    { id: 'native', formats: ['.exe', '.so'], support: 'core' as const },
    { id: 'android-code', formats: ['.apk'], support: 'provider' as const, provider: 'jadx' as const },
    { id: 'runtime-state', formats: ['内存 dump'], support: 'unsupported' as const },
  ],
  providers: [
    {
      id: 'jadx' as const,
      envVariable: 'REA_JADX_MCP_JAR',
      value: 'D:/engines/jadx-all.jar',
      source: 'file' as const,
      installed: true,
    },
    { id: 'adb' as const, envVariable: 'REA_ADB_PATH', installed: false },
  ],
}

describe('capability panel', () => {
  it('renders one row per format with its support state', () => {
    const Panel = createCapabilityPanel(React as never, translate)
    const html = renderToStaticMarkup(createElement(Panel, { view }))
    expect(html).toContain('drea-caps')
    expect(html).toContain('catalog.caps.title')
    expect(html).toContain('catalog.caps.rows.native.title')
    expect(html).toContain('catalog.caps.rows.android-code.detail')
    expect(html).toContain('drea-caps-state is-core')
    expect(html).toContain('drea-caps-state is-provider')
    expect(html).toContain('drea-caps-state is-unsupported')
    expect(html).toContain('drea-caps-requires')
    expect(html).toContain('catalog.caps.providers.jadx')
    expect(html).toContain('data-support="unsupported"')
  })

  it('explains provider readiness and keeps the configured path visible', () => {
    const Panel = createCapabilityPanel(React as never, translate)
    const html = renderToStaticMarkup(createElement(Panel, { view }))
    expect(html).toContain('REA_JADX_MCP_JAR')
    expect(html).toContain('D:/engines/jadx-all.jar')
    expect(html).toContain('catalog.caps.ready')
    expect(html).toContain('catalog.caps.notConfigured')
    expect(html).toContain('data-on="true"')
  })

  it('renders only the section when no capability data exists', () => {
    const Panel = createCapabilityPanel(React as never, translate)
    const html = renderToStaticMarkup(createElement(Panel, { view: { formats: [], providers: [] } }))
    expect(html).toContain('catalog.caps.providersTitle')
    expect(html).not.toContain('drea-caps-row')
  })
})
