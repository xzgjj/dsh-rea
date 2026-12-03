import { describe, expect, it, vi } from 'vitest'

import {
  allowsTool,
  isCapabilityProfile,
  registerCapabilityGuard,
  toolGuard,
  type CapabilityContext,
} from './capabilities.js'

describe('capability profiles', () => {
  it('accepts only the three documented profile names', () => {
    expect(isCapabilityProfile('safe-chat')).toBe(true)
    expect(isCapabilityProfile('rea-readonly')).toBe(true)
    expect(isCapabilityProfile('full')).toBe(true)
    expect(isCapabilityProfile('read-only')).toBe(false)
    expect(isCapabilityProfile(1)).toBe(false)
  })

  it('keeps the full surface for `full`', () => {
    expect(allowsTool('full', 'bash')).toBe(true)
    expect(allowsTool('full', 'mcp__rea__analyze')).toBe(true)
    expect(toolGuard('full')).toBeUndefined()
  })

  it('allows only chat and read-only web tools in `safe-chat`', () => {
    expect(allowsTool('safe-chat', 'ask_user_question')).toBe(true)
    expect(allowsTool('safe-chat', 'rea_web_search')).toBe(true)
    expect(allowsTool('safe-chat', 'rea_web_fetch')).toBe(true)
    expect(allowsTool('safe-chat', 'bash')).toBe(false)
    expect(allowsTool('safe-chat', 'read')).toBe(false)
    expect(allowsTool('safe-chat', 'mcp__rea__strings')).toBe(false)
  })

  it('adds the REA MCP tools in `rea-readonly`', () => {
    expect(allowsTool('rea-readonly', 'mcp__rea__strings')).toBe(true)
    expect(allowsTool('rea-readonly', 'rea_web_fetch')).toBe(true)
    expect(allowsTool('rea-readonly', 'write')).toBe(false)
    expect(allowsTool('rea-readonly', 'bash')).toBe(false)
  })

  it('returns a denial message naming the tool and the profile', () => {
    const guard = toolGuard('safe-chat')
    expect(guard?.({ name: 'bash' })).toBe('TOOL_DENIED: bash is outside the safe-chat profile')
    expect(guard?.({ name: 'rea_web_fetch' })).toBeUndefined()
  })

  it('registers the guard once and tolerates a Host without guard()', () => {
    const guard = vi.fn(() => () => {})
    const ctx: CapabilityContext = { tools: { guard } }
    registerCapabilityGuard(ctx, 'rea-readonly')
    expect(guard).toHaveBeenCalledTimes(1)

    registerCapabilityGuard(undefined, 'safe-chat')
    registerCapabilityGuard({}, 'safe-chat')
    registerCapabilityGuard({ tools: {} }, 'safe-chat')
    expect(guard).toHaveBeenCalledTimes(1)

    const throwing = vi.fn(() => {
      throw new Error('scope closed')
    })
    expect(() => registerCapabilityGuard({ tools: { guard: throwing } }, 'safe-chat')).not.toThrow()
  })
})
