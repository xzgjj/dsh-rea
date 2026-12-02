/**
 * Test double for the REA MCP server: answers initialize and tools/list over
 * newline-delimited JSON-RPC on stdio.
 */
import { createInterface } from 'node:readline'

// A timing-out parent closes the pipe while a reply may still be queued; a
// closed stdout is expected in that case and must not crash the fixture.
process.stdout.on('error', () => {})

const send = message => {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

const rl = createInterface({ input: process.stdin })
rl.on('line', line => {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  if (message.method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'fake', version: '1.0.0' },
      },
    })
    return
  }
  if (message.method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        tools: [
          { name: 'binary_session', description: 'Open a target session' },
          { name: 'discover_tools', description: 'Load more tools' },
        ],
      },
    })
  }
})
