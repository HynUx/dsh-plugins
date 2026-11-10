/**
 * Host half: serve the OpenCode Go usage endpoint to the composer chip.
 *
 * The browser never sees the bearer token. The Host resolves it, asks the
 * provider, and re-serves a cached reading with the polling cadence the chip
 * should use. The route is an exact Connection Fetch route, so only the
 * authenticated owner page reaches it.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import { fetchQuota, defaultAuthFile, type QuotaRequestOptions } from './usage.ts'
import { QUOTA_ROUTE, type QuotaResponse, type QuotaWindows } from './shared.ts'

/** Deployment-varying inputs for the Host half. */
export interface QuotaConfig {
  /** Absolute OpenCode Go usage endpoint. */
  endpoint?: string
  /** Environment variable naming the bearer token; an empty string disables it. */
  apiKeyEnv?: string
  /** OpenCode CLI auth file; an empty string disables it. */
  authFile?: string
  /** How long one reading is served before asking the provider again, in milliseconds. */
  refreshIntervalMs?: number
  /** Bound on one upstream request, in milliseconds. */
  requestTimeoutMs?: number
  /** How long a failed refresh keeps serving the last reading, in milliseconds. */
  staleGraceMs?: number
  /** User-Agent sent to the provider. */
  userAgent?: string
}

/** Bounds the Host enforces on the intervals above. */
const MIN_REFRESH_INTERVAL_MS = 5_000
const MIN_REQUEST_TIMEOUT_MS = 1_000

/** Resolved settings, with every default applied. */
interface ResolvedOptions extends Required<QuotaRequestOptions> {
  readonly staleGraceMs: number
}

/**
 * Validate one configuration value as a finite number within bounds.
 * @param subject - field name for the failure message.
 * @param value - configured value.
 * @param fallback - value used when the field is absent.
 * @param minimum - smallest accepted value.
 * @returns the configured or fallback value.
 * @throws {Error} when the field is present but not a finite number at or above the minimum.
 */
function interval(subject: string, value: number | undefined, fallback: number, minimum: number): number {
  if (value === undefined) return fallback
  if (!Number.isFinite(value) || value < minimum) {
    throw new Error(`opencode-go-quota: ${subject} must be a finite number of at least ${minimum} ms`)
  }
  return Math.round(value)
}

/**
 * Apply defaults and reject unusable configuration at load.
 * @param config - row configuration from the profile patch.
 * @returns the resolved settings.
 * @throws {Error} when a field cannot be used.
 */
export function resolveOptions(config: QuotaConfig = {}): ResolvedOptions {
  const endpoint = config.endpoint ?? 'https://opencode.ai/zen/go/v1/usage'
  let parsed: URL
  try {
    parsed = new URL(endpoint)
  } catch {
    throw new Error(`opencode-go-quota: endpoint is not a URL: ${endpoint}`)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`opencode-go-quota: endpoint must be http or https: ${endpoint}`)
  }
  const authFile = config.authFile ?? defaultAuthFile()
  return {
    endpoint: parsed.href,
    apiKeyEnv: config.apiKeyEnv ?? 'OPENCODE_GO_API_KEY',
    authFile: authFile.startsWith('~/') ? `${process.env.HOME ?? ''}${authFile.slice(1)}` : authFile,
    refreshIntervalMs: interval('refreshIntervalMs', config.refreshIntervalMs, 30_000, MIN_REFRESH_INTERVAL_MS),
    requestTimeoutMs: interval('requestTimeoutMs', config.requestTimeoutMs, 10_000, MIN_REQUEST_TIMEOUT_MS),
    staleGraceMs: interval('staleGraceMs', config.staleGraceMs, 600_000, 0),
    userAgent: config.userAgent ?? 'dsh-opencode-go-quota/0.1',
  }
}

/** One served reading and when it was produced, for the refresh window. */
interface Cached {
  readonly response: QuotaResponse
  readonly at: number
}

/** The reading cache shared by every request the chip makes. */
interface QuotaCache {
  /** Answer the route, reusing a reading inside the refresh window. */
  read(): Promise<QuotaResponse>
}

/**
 * Build the refresh cache: one upstream request at a time, a reading per
 * interval, and the last good reading during a short outage.
 * @param options - resolved settings.
 * @param log - warning sink for refresh failures.
 * @returns the cache the route reads from.
 */
function createQuotaCache(options: ResolvedOptions, log: (message: string) => void): QuotaCache {
  let cached: Cached | undefined
  let inflight: Promise<QuotaResponse> | undefined
  let reported: string | undefined

  const refresh = async (): Promise<QuotaResponse> => {
    const result = await fetchQuota(options)
    const fetchedAt = new Date().toISOString()
    if (result.ok) {
      const response: QuotaResponse = {
        ok: true,
        fetchedAt,
        refreshIntervalMs: options.refreshIntervalMs,
        windows: result.windows satisfies QuotaWindows,
      }
      cached = { response, at: Date.now() }
      reported = undefined
      return response
    }
    if (reported !== result.code) {
      reported = result.code
      log(`opencode-go-quota: ${result.code}: ${result.message}`)
    }
    if (cached?.response.ok === true && Date.now() - cached.at <= options.staleGraceMs) {
      return { ...cached.response, stale: true, error: { code: result.code, message: result.message } }
    }
    const response: QuotaResponse = {
      ok: false,
      fetchedAt,
      refreshIntervalMs: options.refreshIntervalMs,
      error: { code: result.code, message: result.message },
    }
    cached = { response, at: Date.now() }
    return response
  }

  return {
    async read() {
      if (cached !== undefined && Date.now() - cached.at < options.refreshIntervalMs) return cached.response
      inflight ??= refresh().finally(() => { inflight = undefined })
      return await inflight
    },
  }
}

/**
 * Mount the quota route for the authenticated owner page.
 * @param ctx - Host plugin context.
 * @param config - row configuration; omitted fields take their defaults.
 * @throws {Error} when the configuration is unusable.
 */
export function apply(ctx: Context, config?: QuotaConfig): void {
  const options = resolveOptions(config)
  const cache = createQuotaCache(options, message => { ctx.logger.warn(message) })
  ctx.inject(['connection'], (child) => {
    child.effect(() => child.connection.fetch.register({
      path: QUOTA_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => new Response(JSON.stringify(await cache.read()), {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      }),
    }), 'opencode-go-quota: usage route')
  })
}
