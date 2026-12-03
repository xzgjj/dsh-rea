/**
 * Minimal MCP stdio client used by `dsh-rea catalog` (and available to future
 * checks). It performs initialize -> initialized -> tools/list and returns the
 * advertised tools.
 */

import { spawn } from 'node:child_process'

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import type { ReaConfig } from '../host/config.js'
import { childEnvironment } from '../host/exec.js'
import { providerEnvironment } from '../host/providers.js'
import { MCP_PROTOCOL_VERSION, REA_MCP_SUBCOMMAND } from '../host/rea-adapter.js'

/** One tool advertised by the REA MCP server. */
export interface McpToolInfo {
  name: string
  description: string
}

interface RpcMessage {
  id?: unknown
  result?: unknown
  error?: { code?: unknown; message?: unknown }
}

/**
 * Start the MCP server, list tools, then stop it.
 *
 * @param config - resolved config.
 * @param timeoutMs - overall handshake budget.
 * @returns advertised tools.
 * @throws ReaError `NODE_INCOMPATIBLE`, `REA_NOT_INSTALLED`, `SPAWN_FAILED`,
 * `TIMEOUT` or `PROVIDER_ERROR`.
 */
export function listMcpTools(config: ReaConfig, timeoutMs = 60_000): Promise<McpToolInfo[]> {
  return new Promise((resolve, reject) => {
    let stderr = ''
    let buffer = ''
    let settled = false
    const pending = new Map<number, (message: RpcMessage) => void>()

    const child = spawn(config.nodeExecutable, [config.reaScript, REA_MCP_SUBCOMMAND], {
      env: childEnvironment(config, providerEnvironment(config)),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const finish = (error?: ReaError, tools?: McpToolInfo[]): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        child.stdin?.end()
      } catch {
        /* already closed */
      }
      if (child.pid !== undefined) {
        try {
          const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore',
          })
          killer.on('error', () => child.kill())
        } catch {
          child.kill()
        }
      }
      if (error !== undefined) reject(error)
      else resolve(tools ?? [])
    }

    const timer = setTimeout(() => {
      finish(new ReaError(ERROR_CODES.TIMEOUT, `MCP handshake exceeded ${timeoutMs} ms`))
    }, timeoutMs)
    timer.unref?.()

    const send = (message: Record<string, unknown>): void => {
      // A timeout may close stdin while the async handshake is still settling;
      // dropping a late frame is expected and must not surface as an error.
      const stdin = child.stdin
      if (stdin === null || stdin.destroyed || !stdin.writable) return
      try {
        stdin.write(`${JSON.stringify(message)}\n`)
      } catch {
        /* the child ended between the guard and the write */
      }
    }

    const request = (id: number, method: string, params: unknown): Promise<RpcMessage> =>
      new Promise((resolveRequest, rejectRequest) => {
        pending.set(id, message => {
          pending.delete(id)
          if (message.error !== undefined) {
            rejectRequest(
              new ReaError(
                ERROR_CODES.PROVIDER_ERROR,
                `MCP ${method} failed: ${String(message.error.message ?? 'unknown')}`,
              ),
            )
            return
          }
          resolveRequest(message)
        })
        send({ jsonrpc: '2.0', id, method, params })
      })

    child.on('error', error => {
      finish(new ReaError(ERROR_CODES.SPAWN_FAILED, `cannot start MCP server: ${error.message}`))
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 64 * 1024) stderr += chunk.toString('utf8')
    })
    child.stdin?.on('error', () => {
      /* a closed stdin during cancellation is already reported by the caller */
    })
    child.on('close', code => {
      if (settled) return
      finish(
        new ReaError(
          ERROR_CODES.PROVIDER_ERROR,
          `MCP server exited before tools/list (code ${code ?? 'null'}): ${stderr.trim().slice(0, 500)}`,
        ),
      )
    })

    child.stdout?.on('data', (chunk: Buffer) => {
      if (buffer.length > 4 << 20) return
      buffer += chunk.toString('utf8')
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        if (line !== '') {
          try {
            const message = JSON.parse(line) as RpcMessage
            if (typeof message.id === 'number') pending.get(message.id)?.(message)
          } catch {
            /* ignore non-JSON lines such as logs */
          }
        }
        newline = buffer.indexOf('\n')
      }
    })

    void (async () => {
      try {
        const initialized = await request(1, 'initialize', {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'dsh-rea', version: '0.1.0' },
        })
        if (initialized.result === undefined) throw new ReaError(ERROR_CODES.PROVIDER_ERROR, 'MCP initialize returned no result')
        send({ jsonrpc: '2.0', method: 'notifications/initialized' })
        const listed = await request(2, 'tools/list', {})
        const tools = readTools(listed.result)
        finish(undefined, tools)
      } catch (error) {
        finish(error instanceof ReaError ? error : new ReaError(ERROR_CODES.INTERNAL, String(error)))
      }
    })()
  })
}

function readTools(result: unknown): McpToolInfo[] {
  if (typeof result !== 'object' || result === null) return []
  const tools = (result as { tools?: unknown }).tools
  if (!Array.isArray(tools)) return []
  return tools.flatMap(tool => {
    if (typeof tool !== 'object' || tool === null) return []
    const record = tool as { name?: unknown; description?: unknown }
    if (typeof record.name !== 'string') return []
    return [{ name: record.name, description: typeof record.description === 'string' ? record.description : '' }]
  })
}
