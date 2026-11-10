/** Unit tests for the Host half's normalization and key discovery. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeUsage, resolveApiKey } from '../src/usage.ts'

const valid = {
  usage: {
    rolling: { status: 'ok', percent: 12, resetsAt: '2026-11-10T18:56:38.000Z' },
    weekly: { status: 'rate-limited', percent: 40, resetsAt: '2026-11-16T00:00:00.000Z' },
    monthly: { status: 'ok', percent: 52, resetsAt: '2026-11-27T10:48:27.000Z' },
  },
}

test('normalizes every window and drains a rate-limited one', () => {
  const result = normalizeUsage(valid)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.windows.rolling, {
    usedPercent: 12,
    remainingPercent: 88,
    status: 'ok',
    resetsAt: '2026-11-10T18:56:38.000Z',
  })
  assert.equal(result.windows.weekly.usedPercent, 100)
  assert.equal(result.windows.weekly.remainingPercent, 0)
  assert.equal(result.windows.monthly.remainingPercent, 48)
})

test('rejects a missing window and an out-of-range percent', () => {
  const missing = normalizeUsage({ usage: { rolling: valid.usage.rolling, weekly: valid.usage.weekly } })
  assert.equal(missing.ok, false)
  const outOfRange = normalizeUsage({
    usage: { ...valid.usage, monthly: { status: 'ok', percent: 140, resetsAt: '2026-11-27T10:48:27.000Z' } },
  })
  assert.equal(outOfRange.ok, false)
})

test('rejects an unparseable reset time', () => {
  const result = normalizeUsage({
    usage: { ...valid.usage, monthly: { status: 'ok', percent: 10, resetsAt: 'soon' } },
  })
  assert.equal(result.ok, false)
})

test('reads the environment before the auth file', async () => {
  process.env.DSH_QUOTA_TEST_KEY = 'env-key'
  try {
    const resolved = await resolveApiKey({ apiKeyEnv: 'DSH_QUOTA_TEST_KEY', authFile: '/nonexistent' })
    assert.deepEqual(resolved, { key: 'env-key', source: 'env' })
  } finally {
    delete process.env.DSH_QUOTA_TEST_KEY
  }
})

test('falls back to the opencode-go entry of the CLI auth file', async () => {
  const read = async (): Promise<string> => JSON.stringify({ opencode: { type: 'api', key: 'other' }, 'opencode-go': { type: 'api', key: 'file-key' } })
  const resolved = await resolveApiKey({ apiKeyEnv: 'DSH_QUOTA_ABSENT_KEY', authFile: '/auth.json' }, read)
  assert.deepEqual(resolved, { key: 'file-key', source: 'auth-file' })
})

test('reports no key when both sources are absent', async () => {
  const resolved = await resolveApiKey(
    { apiKeyEnv: 'DSH_QUOTA_ABSENT_KEY', authFile: '/auth.json' },
    async () => { throw new Error('ENOENT') },
  )
  assert.equal(resolved, undefined)
})
