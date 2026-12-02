/**
 * `/rea/api/*` request handling, independent of the HTTP carrier.
 *
 * `handleApi` is a pure async function over a request description, which keeps
 * the routing and error mapping unit-testable. The Node adapter in
 * `src/host/index.ts` only reads/writes the socket.
 */

import {
  CONTRACT_VERSION,
  ERROR_CODES,
  ReaError,
  isJobKind,
  type CatalogView,
  type JobRequest,
  type McpInfo,
  type RuntimeInfo,
  type StatusSnapshot,
  type TargetInfo,
} from '../shared/contract.js'
import { validateTargetInput } from '../shared/target.js'
import type { JobManager } from './jobs.js'

/** Carrier-neutral request. */
export interface ApiRequest {
  method: string
  url: string
  body?: unknown
}

/** Carrier-neutral response. */
export interface ApiResponse {
  status: number
  body: unknown
}

/** Everything the routes read or mutate. */
export interface RouteDeps {
  runtime: () => Promise<RuntimeInfo>
  mcp: () => Promise<McpInfo>
  jobs: Pick<JobManager, 'start' | 'get' | 'cancel' | 'runningCount'>
  restart: () => Promise<void>
  catalog: () => CatalogView
  targetInfo: (path: string) => Promise<TargetInfo>
  maxJobs: number
}

const HTTP_STATUS: Record<string, number> = {
  INVALID_REQUEST: 400,
  INVALID_TARGET: 400,
  TARGET_NOT_FOUND: 404,
  TARGET_NOT_FILE: 400,
  REA_NOT_INSTALLED: 503,
  NODE_INCOMPATIBLE: 503,
  ENGINE_MISSING: 503,
  JOB_NOT_FOUND: 404,
  JOB_LIMIT: 429,
  NOT_FOUND: 404,
  TIMEOUT: 504,
  CANCELED: 409,
  SPAWN_FAILED: 502,
  PROVIDER_ERROR: 500,
  INTERNAL: 500,
}

function ok(data: unknown): ApiResponse {
  return { status: 200, body: { ok: true, data } }
}

function failure(error: unknown): ApiResponse {
  const payload =
    error instanceof ReaError
      ? error.toPayload()
      : {
          code: ERROR_CODES.INTERNAL,
          message: error instanceof Error ? error.message : String(error),
        }
  return { status: HTTP_STATUS[payload.code] ?? 500, body: { ok: false, error: payload } }
}

/**
 * Route one API call.
 *
 * @param request - method, URL and parsed JSON body.
 * @param deps - runtime accessors and the job manager.
 * @returns the response the adapter should write.
 */
export async function handleApi(request: ApiRequest, deps: RouteDeps): Promise<ApiResponse> {
  try {
    return await route(request, deps)
  } catch (error) {
    return failure(error)
  }
}

async function route(request: ApiRequest, deps: RouteDeps): Promise<ApiResponse> {
  const { pathname } = new URL(request.url, 'http://dsh-rea.invalid')
  const path = pathname.replace(/\/+$/, '')
  const method = request.method.toUpperCase()

  if (path === '/rea/api/status' && method === 'GET') {
    const [runtime, mcp] = await Promise.all([deps.runtime(), deps.mcp()])
    const snapshot: StatusSnapshot = {
      ok: runtime.nodeCompatible && runtime.reaInstalled && runtime.reaSupported,
      contractVersion: CONTRACT_VERSION,
      runtime,
      mcp,
      jobs: { running: deps.jobs.runningCount, limit: deps.maxJobs },
    }
    return ok(snapshot)
  }

  if (path === '/rea/api/restart' && method === 'POST') {
    await deps.restart()
    return ok({ restarted: true })
  }

  if (path === '/rea/api/catalog' && method === 'GET') {
    return ok(deps.catalog())
  }

  if (path === '/rea/api/jobs' && method === 'POST') {
    const jobRequest = parseJobRequest(request.body)
    if (jobRequest.kind !== 'doctor') {
      const target = validateTargetInput(jobRequest.target)
      if (!target.ok) throw new ReaError(ERROR_CODES.INVALID_TARGET, target.reason)
      const info = await deps.targetInfo(target.path)
      if (!info.exists) {
        throw new ReaError(ERROR_CODES.TARGET_NOT_FOUND, 'target does not exist', { path: target.path })
      }
      jobRequest.target = info.path
    }
    const view = deps.jobs.start(jobRequest)
    return { status: 202, body: { ok: true, data: view } }
  }

  const jobMatch = /^\/rea\/api\/jobs\/([^/]+)$/.exec(path)
  if (jobMatch !== null) {
    const id = decodeURIComponent(jobMatch[1] as string)
    if (method === 'GET') {
      const view = deps.jobs.get(id)
      if (view === undefined) throw new ReaError(ERROR_CODES.JOB_NOT_FOUND, `unknown job ${id}`)
      return ok(view)
    }
    if (method === 'DELETE') {
      return ok(deps.jobs.cancel(id))
    }
  }

  throw new ReaError(ERROR_CODES.NOT_FOUND, `no route for ${method} ${pathname}`)
}

function parseJobRequest(body: unknown): JobRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'request body must be a JSON object')
  }
  const source = body as Record<string, unknown>
  if (!isJobKind(source.kind)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'kind must be a known job kind')
  }
  const request: JobRequest = { kind: source.kind }
  if (typeof source.target === 'string') request.target = source.target
  if (typeof source.selector === 'string') request.selector = source.selector
  if (typeof source.provider === 'string') request.provider = source.provider
  return request
}
