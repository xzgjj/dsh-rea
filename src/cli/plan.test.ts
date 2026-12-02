import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG } from '../host/config.js'
import { planYaml } from './plan.js'

describe('planYaml', () => {
  it('renders the workbench row with the resolved paths', () => {
    const yaml = planYaml(DEFAULT_CONFIG)
    expect(yaml).toContain('id: dsh-rea')
    expect(yaml).toContain("name: 'dsh-rea-studio'")
    expect(yaml).toContain(`nodeExecutable: '${DEFAULT_CONFIG.nodeExecutable}'`)
    expect(yaml).toContain(`reaScript: '${DEFAULT_CONFIG.reaScript}'`)
    expect(yaml).toContain(`ghidraHome: '${DEFAULT_CONFIG.ghidraHome}'`)
    expect(yaml).toContain(`jobTimeoutMs: ${DEFAULT_CONFIG.jobTimeoutMs}`)
  })

  it('does not add a second mcp-client row', () => {
    expect(planYaml(DEFAULT_CONFIG)).not.toContain('rea-mcp')
  })

  it('follows a customized MCP server name', () => {
    const yaml = planYaml({ ...DEFAULT_CONFIG, mcpServerName: 'rea-lab' })
    expect(yaml).toContain("mcpServerName: 'rea-lab'")
  })

  it('escapes single quotes in values', () => {
    const yaml = planYaml({ ...DEFAULT_CONFIG, engineRoot: "D:/it's" })
    expect(yaml).toContain("engineRoot: 'D:/it''s'")
  })
})
