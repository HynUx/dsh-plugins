/**
 * Upstream OpenCode Go quota request: key resolution, HTTP call, and strict
 * normalization into the wire vocabulary. Every failure the chip can render is
 * a value here; nothing throws past {@link fetchQuota}.
 */
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { QuotaErrorCode, QuotaWindow, QuotaWindowId, QuotaWindows } from './shared.ts'

/** Window ids in display order. */
export const WINDOW_IDS: readonly QuotaWindowId[] = ['rolling', 'weekly', 'monthly']

/** Where a request takes its bearer token from. */
export type ApiKeySource = 'env' | 'auth-file'

/** A resolved OpenCode Go bearer token. */
export interface ResolvedApiKey {
  readonly key: string
  readonly source: ApiKeySource
}

/** Inputs one quota request needs after configuration defaulting. */
export interface QuotaRequestOptions {
  /** Absolute usage endpoint. */
  readonly endpoint: string
  /** Environment variable naming the token; empty disables the lookup. */
  readonly apiKeyEnv: string
  /** OpenCode CLI auth file; empty disables the lookup. */
  readonly authFile: string
  /** Bound on the upstream call, in milliseconds. */
  readonly requestTimeoutMs: number
  /** User-Agent the provider sees. */
  readonly userAgent: string
}

/** One settled quota request. */
export type QuotaResult =
  | { readonly ok: true; readonly windows: QuotaWindows }
  | { readonly ok: false; readonly code: QuotaErrorCode; readonly message: string }

/** The OpenCode CLI's auth entry, as far as this plugin reads it. */
interface AuthEntry {
  readonly type?: unknown
  readonly key?: unknown
}

/**
 * Where the OpenCode CLI keeps its API-key file when `XDG_DATA_HOME` is unset.
 * @returns the auth file path below the user's home directory.
 */
export function defaultAuthFile(): string {
  const dataHome = process.env.XDG_DATA_HOME
  return join(dataHome === undefined || dataHome === '' ? join(homedir(), '.local', 'share') : dataHome, 'opencode', 'auth.json')
}

/**
 * Pick the bearer token from the environment first, then from the CLI's auth file.
 *
 * The OpenCode CLI stores `opencode-go` for `opencode auth login -p opencode-go`,
 * and older manual setups used `opencode`; both carry an `api` entry.
 * @param options - endpoint, environment variable name, and auth file path.
 * @param readAuthFile - file reader, injectable for tests.
 * @returns the token and its source, or undefined when nothing is configured.
 */
export async function resolveApiKey(
  options: Pick<QuotaRequestOptions, 'apiKeyEnv' | 'authFile'>,
  readAuthFile: (path: string) => Promise<string> = path => readFile(path, 'utf8'),
): Promise<ResolvedApiKey | undefined> {
  const fromEnv = options.apiKeyEnv === '' ? undefined : process.env[options.apiKeyEnv]?.trim()
  if (fromEnv !== undefined && fromEnv !== '') return { key: fromEnv, source: 'env' }
  if (options.authFile === '') return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(await readAuthFile(options.authFile))
  } catch {
    return undefined
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined
  const entries = parsed as Record<string, unknown>
  for (const name of ['opencode-go', 'opencode']) {
    const entry = entries[name]
    if (typeof entry !== 'object' || entry === null) continue
    const candidate = entry as AuthEntry
    if (typeof candidate.key !== 'string') continue
    const key = candidate.key.trim()
    if (key === '') continue
    return { key, source: 'auth-file' }
  }
  return undefined
}

/** One window as the provider writes it. */
interface RawWindow {
  readonly status: unknown
  readonly percent: unknown
  readonly resetsAt: unknown
}

/**
 * Read the provider's `usage` object into the wire vocabulary.
 * @param payload - parsed JSON body of the usage endpoint.
 * @returns the three windows, or a contract failure naming the first bad field.
 */
export function normalizeUsage(payload: unknown): QuotaResult {
  if (typeof payload !== 'object' || payload === null) return invalid('the response body is not a JSON object')
  const usage = (payload as { usage?: unknown }).usage
  if (typeof usage !== 'object' || usage === null || Array.isArray(usage)) return invalid('the response has no usage object')
  const windows = usage as Record<string, unknown>
  const normalized = {} as Record<QuotaWindowId, QuotaWindow>
  for (const id of WINDOW_IDS) {
    const raw = windows[id]
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return invalid(`the ${id} window is missing`)
    const window = raw as RawWindow
    if (window.status !== 'ok' && window.status !== 'rate-limited') {
      return invalid(`the ${id} status is neither ok nor rate-limited`)
    }
    const percent = window.percent
    if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100) {
      return invalid(`the ${id} percent is not a number from 0 to 100`)
    }
    if (typeof window.resetsAt !== 'string' || !Number.isFinite(Date.parse(window.resetsAt))) {
      return invalid(`the ${id} resetsAt is not an ISO timestamp`)
    }
    const used = window.status === 'rate-limited' ? 100 : percent
    normalized[id] = {
      usedPercent: used,
      remainingPercent: 100 - used,
      status: window.status,
      resetsAt: new Date(Date.parse(window.resetsAt)).toISOString(),
    }
  }
  return { ok: true, windows: normalized }
}

/**
 * Ask OpenCode Go how much of each window is left.
 * @param options - resolved endpoint, auth lookups, timeout, and User-Agent.
 * @param fetchImpl - fetch implementation, injectable for tests.
 * @returns the windows, or the classified failure the chip reports.
 */
export async function fetchQuota(
  options: QuotaRequestOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<QuotaResult> {
  const apiKey = await resolveApiKey(options)
  if (apiKey === undefined) {
    return { ok: false, code: 'auth-missing', message: `no OpenCode Go key in ${options.apiKeyEnv} or ${options.authFile}` }
  }
  let response: Response
  try {
    response = await fetchImpl(options.endpoint, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${apiKey.key}`,
        accept: 'application/json',
        'user-agent': options.userAgent,
      },
      signal: AbortSignal.timeout(options.requestTimeoutMs),
    })
  } catch (error: unknown) {
    return { ok: false, code: 'network', message: messageOf(error) }
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    if (response.status === 401 || response.status === 403) {
      if (body.includes('EntitlementError')) {
        return { ok: false, code: 'not-subscribed', message: 'OpenCode Go reports no active subscription for this key' }
      }
      return { ok: false, code: 'unauthorized', message: `OpenCode Go rejected the key (HTTP ${response.status})` }
    }
    return { ok: false, code: 'network', message: `OpenCode Go answered HTTP ${response.status}` }
  }
  let payload: unknown
  try {
    payload = await response.json()
  } catch (error: unknown) {
    return { ok: false, code: 'invalid-response', message: `the body is not JSON: ${messageOf(error)}` }
  }
  return normalizeUsage(payload)
}

/**
 * Read the provider's response fields without letting an unexpected key leak
 * the bearer token into a log line.
 * @param detail - what was wrong with the contract.
 * @returns the invalid-response failure.
 */
function invalid(detail: string): QuotaResult {
  return { ok: false, code: 'invalid-response', message: detail }
}

/**
 * Render any thrown value as a short message.
 * @param error - the thrown value.
 * @returns its message text.
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
