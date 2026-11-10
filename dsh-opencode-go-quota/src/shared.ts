/**
 * Wire vocabulary shared by the Host half and the composer chip. Both faces
 * bundle their own copy; only the JSON below crosses between them.
 */

/** Exact Fetch route the Host registers and the chip polls. */
export const QUOTA_ROUTE = '/api/opencode-go-quota'

/** The three OpenCode Go metering windows, in display order. */
export type QuotaWindowId = 'rolling' | 'weekly' | 'monthly'

/** One metering window as OpenCode Go reports it. */
export interface QuotaWindow {
  /** Percent of the window already spent, 0-100. */
  readonly usedPercent: number
  /** Percent still available, 0-100. */
  readonly remainingPercent: number
  /** `rate-limited` means the provider refuses requests until the window resets. */
  readonly status: 'ok' | 'rate-limited'
  /** Absolute reset instant, ISO 8601. */
  readonly resetsAt: string
}

/** The three windows keyed by id. */
export type QuotaWindows = Readonly<Record<QuotaWindowId, QuotaWindow>>

/** Why the Host has no live quota to report. */
export type QuotaErrorCode =
  | 'auth-missing'
  | 'unauthorized'
  | 'not-subscribed'
  | 'network'
  | 'invalid-response'

/** A live reading, plus the polling cadence the Host wants the chip to use. */
export interface QuotaSnapshot {
  readonly ok: true
  /** When this reading was fetched from OpenCode Go, ISO 8601. */
  readonly fetchedAt: string
  /** Delay the Client should wait before asking again, in milliseconds. */
  readonly refreshIntervalMs: number
  readonly windows: QuotaWindows
  /** The last good reading, re-served because the newest request failed. */
  readonly stale?: true
  /** The newest request's failure, present only together with `stale`. */
  readonly error?: { readonly code: QuotaErrorCode; readonly message: string }
}

/** No live reading: the chip stays out of the composer. */
export interface QuotaFailure {
  readonly ok: false
  /** When the failing request settled, ISO 8601. */
  readonly fetchedAt: string
  readonly refreshIntervalMs: number
  readonly error: { readonly code: QuotaErrorCode; readonly message: string }
}

/** One answer of {@link QUOTA_ROUTE}. */
export type QuotaResponse = QuotaSnapshot | QuotaFailure
