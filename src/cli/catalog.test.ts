import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIG } from '../host/config.js'
import { listMcpTools } from './catalog.js'

const fixture = fileURLToPath(new URL('../../test/fixtures/fake-mcp.mjs', import.meta.url))

describe('listMcpTools', () => {
  it('performs initialize and tools/list over stdio', async () => {
    const tools = await listMcpTools(
      { ...DEFAULT_CONFIG, nodeExecutable: process.execPath, reaScript: fixture },
      10_000,
    )
    expect(tools).toEqual([
      { name: 'binary_session', description: 'Open a target session' },
      { name: 'discover_tools', description: 'Load more tools' },
    ])
  })

  it('times out when the server never answers', async () => {
    await expect(
      listMcpTools({ ...DEFAULT_CONFIG, nodeExecutable: process.execPath, reaScript: fixture }, 1),
    ).rejects.toMatchObject({ code: 'TIMEOUT' })
  })
})
