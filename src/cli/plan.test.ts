import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG } from '../host/config.js'
import { planYaml } from './plan.js'

describe('planYaml', () => {
  it('renders both Loader rows with the resolved paths', () => {
    const yaml = planYaml(DEFAULT_CONFIG)
    expect(yaml).toContain('id: rea-mcp')
    expect(yaml).toContain('id: dsh-rea')
    expect(yaml).toContain(`command: '${DEFAULT_CONFIG.nodeExecutable}'`)
    expect(yaml).toContain(`- '${DEFAULT_CONFIG.reaScript}'`)
    expect(yaml).toContain(`GHIDRA_INSTALL_DIR: '${DEFAULT_CONFIG.ghidraHome}'`)
    expect(yaml).toContain("REA_MCP_TOOL_CATALOG_PROFILE: 'hot-cold'")
    expect(yaml).toContain(`jobTimeoutMs: ${DEFAULT_CONFIG.jobTimeoutMs}`)
  })

  it('escapes single quotes in values', () => {
    const yaml = planYaml({ ...DEFAULT_CONFIG, engineRoot: "D:/it's" })
    expect(yaml).toContain("engineRoot: 'D:/it''s'")
  })
})
