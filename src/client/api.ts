/**
 * Browser-side client for `/rea/api/*`.
 *
 * Every helper takes a `fetch` implementation so tests can run without a
 * server. Failures are thrown as {@link ApiError} with the Host's error code.
 */

import type { CatalogView, ChatRequest, ChatResponse, JobRequest, JobView, StatusSnapshot } from '../shared/contract.js'

/** Fetch-compatible function. */
export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{
  ok: boolean
  status: number
  json(): Promise<unknown>
}>

/** Error carrying the Host's machine-readable code. */
export class ApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

interface ApiEnvelope {
  ok?: unknown
  data?: unknown
  error?: { code?: unknown; message?: unknown }
}

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
}

async function call<T>(
  fetchImpl: FetchLike,
  path: string,
  init?: { method?: string; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  let response: Awaited<ReturnType<FetchLike>>
  try {
    response = await fetchImpl(path, {
      method: init?.method ?? 'GET',
      headers: init?.body === undefined ? {} : { 'content-type': 'application/json' },
      ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(init?.signal === undefined ? {} : { signal: init.signal }),
    })
  } catch (error) {
    if (isAbort(error)) throw new ApiError('CANCELED', 'request aborted', 0)
    throw new ApiError('INTERNAL', error instanceof Error ? error.message : String(error), 0)
  }
  let payload: ApiEnvelope
  try {
    payload = (await response.json()) as ApiEnvelope
  } catch {
    throw new ApiError('INTERNAL', `HTTP ${response.status}: response is not JSON`, response.status)
  }
  if (payload.ok === true) return payload.data as T
  const code = typeof payload.error?.code === 'string' ? payload.error.code : 'INTERNAL'
  const message = typeof payload.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
  throw new ApiError(code, message, response.status)
}

/** Read the status snapshot; `force` bypasses the Host's runtime cache. */
export function getStatus(fetchImpl: FetchLike, force = false): Promise<StatusSnapshot> {
  return call<StatusSnapshot>(fetchImpl, force ? '/rea/api/status?refresh=1' : '/rea/api/status')
}

/** Read the tool catalog. */
export function getCatalog(fetchImpl: FetchLike): Promise<CatalogView> {
  return call<CatalogView>(fetchImpl, '/rea/api/catalog')
}

/** One model turn: planning chat or result annotation. */
export function chat(fetchImpl: FetchLike, request: ChatRequest): Promise<ChatResponse> {
  return call<ChatResponse>(fetchImpl, '/rea/api/chat', { method: 'POST', body: request })
}

/** Start an analysis job. */
export function startJob(fetchImpl: FetchLike, request: JobRequest): Promise<JobView> {
  return call<JobView>(fetchImpl, '/rea/api/jobs', { method: 'POST', body: request })
}

/** Read one job. */
export function readJob(fetchImpl: FetchLike, id: string, signal?: AbortSignal): Promise<JobView> {
  return call<JobView>(
    fetchImpl,
    `/rea/api/jobs/${encodeURIComponent(id)}`,
    signal === undefined ? {} : { signal },
  )
}

/** Read the recent job list (newest first). */
export function listJobs(fetchImpl: FetchLike): Promise<JobView[]> {
  return call<JobView[]>(fetchImpl, '/rea/api/jobs')
}

/** Cancel one job. */
export function cancelJob(fetchImpl: FetchLike, id: string): Promise<JobView> {
  return call<JobView>(fetchImpl, `/rea/api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/** Restart the MCP server. */
export function restartServer(fetchImpl: FetchLike): Promise<{ restarted: boolean }> {
  return call<{ restarted: boolean }>(fetchImpl, '/rea/api/restart', { method: 'POST' })
}

/** Whether a job has stopped changing. */
export function isFinished(job: JobView): boolean {
  return job.state === 'succeeded' || job.state === 'failed' || job.state === 'canceled'
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new ApiError('CANCELED', 'polling aborted', 0))
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new ApiError('CANCELED', 'polling aborted', 0))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Poll one job until it reaches a terminal state or the caller aborts.
 *
 * @param fetchImpl - fetch implementation.
 * @param id - job id.
 * @param options - poll interval and abort signal.
 * @returns the terminal job view.
 */
export async function waitForJob(
  fetchImpl: FetchLike,
  id: string,
  options: { intervalMs?: number; signal?: AbortSignal } = {},
): Promise<JobView> {
  const interval = options.intervalMs ?? 700
  for (;;) {
    if (options.signal?.aborted === true) throw new ApiError('CANCELED', 'polling aborted', 0)
    const job = await readJob(fetchImpl, id, options.signal)
    if (isFinished(job)) return job
    await sleep(interval, options.signal)
  }
}
