/**
 * Browser half state: one shared poller for the sidebar gauge. The route is
 * same-origin and cookie-authenticated, so no transport state is duplicated
 * here; the snapshot only carries the last answer.
 */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import { QUOTA_ROUTE, type QuotaErrorCode, type QuotaResponse, type QuotaWindowId } from '../shared.ts'

/** What the chip renders. */
export interface QuotaState {
  /** Latest accepted answer; absent until the first request settles. */
  readonly response: QuotaResponse | undefined
  /** Whether a request is in flight, for the panel's quiet refresh hint. */
  readonly refreshing: boolean
}

/** Polling cadence used until the Host reports its own. */
const DEFAULT_REFRESH_INTERVAL_MS = 30_000

/** Slow retry after a transport failure the Host could not answer to. */
const RETRY_INTERVAL_MS = 60_000

/** Required window ids, used only to reject a malformed wire answer. */
const WINDOW_IDS: readonly QuotaWindowId[] = ['rolling', 'weekly', 'monthly']

/** Known failure codes, used only to reject a malformed wire answer. */
const ERROR_CODES: readonly QuotaErrorCode[] = ['auth-missing', 'unauthorized', 'not-subscribed', 'network', 'invalid-response']

/**
 * Accept a wire answer only when the fields the chip reads are present.
 * @param value - parsed JSON body.
 * @returns the answer, or undefined when it is not one this plugin wrote.
 */
export function parseQuotaResponse(value: unknown): QuotaResponse | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const body = value as Record<string, unknown>
  if (typeof body.refreshIntervalMs !== 'number' || !Number.isFinite(body.refreshIntervalMs)) return undefined
  if (body.ok !== true) {
    const error = body.error as Record<string, unknown> | undefined
    if (typeof error !== 'object' || error === null) return undefined
    if (!ERROR_CODES.includes(error.code as QuotaErrorCode) || typeof error.message !== 'string') return undefined
    if (typeof body.fetchedAt !== 'string') return undefined
    return body as unknown as QuotaResponse
  }
  if (typeof body.fetchedAt !== 'string') return undefined
  const windows = body.windows
  if (typeof windows !== 'object' || windows === null) return undefined
  for (const id of WINDOW_IDS) {
    const window = (windows as Record<string, unknown>)[id]
    if (typeof window !== 'object' || window === null) return undefined
    const row = window as Record<string, unknown>
    if (typeof row.usedPercent !== 'number' || typeof row.remainingPercent !== 'number') return undefined
    if (typeof row.resetsAt !== 'string' || !Number.isFinite(Date.parse(row.resetsAt))) return undefined
    if (row.status !== 'ok' && row.status !== 'rate-limited') return undefined
  }
  return body as unknown as QuotaResponse
}

/** The chip's read-only observable plus the lifetime hooks its owner needs. */
export interface QuotaStore {
  /** Snapshot source bound through the slot's `hooks` compartment. */
  readonly source: HostObservable<QuotaState>
  /** Start polling; the returned disposer stops the timer and the listener. */
  start(): () => void
}

/**
 * Create the shared poller. It fetches once at start, then on the cadence the
 * Host reports, and immediately again when the page becomes visible.
 * @returns the observable and its start/dispose pair.
 */
export function createQuotaStore(): QuotaStore {
  let state: QuotaState = { response: undefined, refreshing: false }
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  const emit = (next: QuotaState): void => {
    state = next
    for (const listener of listeners) listener()
  }

  const schedule = (delay: number): void => {
    if (disposed) return
    clearTimeout(timer)
    timer = setTimeout(() => { void refresh() }, delay)
  }

  const refresh = async (): Promise<void> => {
    if (disposed) return
    if (document.visibilityState === 'hidden') {
      schedule(RETRY_INTERVAL_MS)
      return
    }
    emit({ response: state.response, refreshing: true })
    let next: QuotaResponse | undefined
    try {
      const response = await fetch(QUOTA_ROUTE, {
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (!response.ok) throw new Error(`quota route answered ${response.status}`)
      next = parseQuotaResponse(await response.json())
    } catch {
      next = undefined
    }
    if (disposed) return
    emit({ response: next ?? state.response, refreshing: false })
    schedule(next?.refreshIntervalMs ?? DEFAULT_REFRESH_INTERVAL_MS)
  }

  const onVisibilityChange = (): void => {
    if (document.visibilityState !== 'visible') return
    clearTimeout(timer)
    void refresh()
  }

  return {
    source: {
      getSnapshot: () => state,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
    start() {
      disposed = false
      document.addEventListener('visibilitychange', onVisibilityChange)
      void refresh()
      return () => {
        disposed = true
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
    },
  }
}
