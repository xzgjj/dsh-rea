/**
 * Browser-side client for `/rea/api/*`.
 *
 * Every helper takes a `fetch` implementation so tests can run without a
 * server. Failures are thrown as {@link ApiError} with the Host's error code.
 */

import type { CatalogView, JobRequest, JobView, StatusSnapshot } from '../shared/contract.js'

/** Fetch-compatible function. */
export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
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

async function call<T>(fetchImpl: FetchLike, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const response = await fetchImpl(path, {
    method: init?.method ?? 'GET',
    headers: init?.body === undefined ? {} : { 'content-type': 'application/json' },
    ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  })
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

/** Read the status snapshot. */
export function getStatus(fetchImpl: FetchLike): Promise<StatusSnapshot> {
  return call<StatusSnapshot>(fetchImpl, '/rea/api/status')
}

/** Read the tool catalog. */
export function getCatalog(fetchImpl: FetchLike): Promise<CatalogView> {
  return call<CatalogView>(fetchImpl, '/rea/api/catalog')
}

/** Start an analysis job. */
export function startJob(fetchImpl: FetchLike, request: JobRequest): Promise<JobView> {
  return call<JobView>(fetchImpl, '/rea/api/jobs', { method: 'POST', body: request })
}

/** Read one job. */
export function readJob(fetchImpl: FetchLike, id: string): Promise<JobView> {
  return call<JobView>(fetchImpl, `/rea/api/jobs/${encodeURIComponent(id)}`)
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
    const job = await readJob(fetchImpl, id)
    if (isFinished(job)) return job
    await new Promise(resolve => setTimeout(resolve, interval))
  }
}
