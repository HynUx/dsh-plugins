/**
 * Sidebar-foot quota gauge: one ring showing the tightest OpenCode Go window,
 * the three remaining percentages beside it, and a click-open panel with reset
 * times. Renders nothing until the Host has a live reading, so a missing key or
 * an unreachable provider adds no chrome.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Tooltip, useDismissOnOutsidePointer } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { QuotaResponse, QuotaWindow, QuotaWindowId } from '../shared.ts'
import { NS, type QuotaKey } from './locales.ts'
import css from './QuotaGauge.module.css'

/** Windows in display order, paired with their dictionary keys. */
const WINDOWS: readonly { readonly id: QuotaWindowId; readonly label: QuotaKey; readonly short: QuotaKey }[] = [
  { id: 'rolling', label: 'window.rolling', short: 'window.rolling.short' },
  { id: 'weekly', label: 'window.weekly', short: 'window.weekly.short' },
  { id: 'monthly', label: 'window.monthly', short: 'window.monthly.short' },
]

/** Percentage at or below which a window reads as nearly spent. */
const WARN_REMAINING = 20

/** Ring geometry on the 14-unit viewBox: 2px stroke, 5.5-unit radius. */
const RING_RADIUS = 5.5
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

/** What the registration injects into the gauge. */
export interface QuotaGaugeInjected {
  hooks: {
    /** Shared quota poller, bound by the renderer as `useQuota`. */
    quota: {
      getSnapshot(): { readonly response: QuotaResponse | undefined; readonly refreshing: boolean }
      subscribe(listener: () => void): () => void
    }
  }
}

/** Full gauge props: sidebar-foot seat runtime, injected poller, and locale seat. */
export type QuotaGaugeProps =
  PropsRuntime<'sidebar.footer.action'> & InjectFace<QuotaGaugeInjected> & PropsLocale<typeof NS>

/**
 * Round a window's remaining share for display.
 * @param window - one metering window.
 * @returns whole percent left, clamped to 0-100.
 */
function remainingOf(window: QuotaWindow): number {
  return Math.min(100, Math.max(0, Math.round(window.remainingPercent)))
}

/**
 * Classify a remaining share for the warning tones.
 * @param remaining - whole percent left.
 * @returns the tone key, or undefined for the ordinary ink.
 */
function toneOf(remaining: number): 'warn' | 'exhausted' | undefined {
  if (remaining === 0) return 'exhausted'
  return remaining <= WARN_REMAINING ? 'warn' : undefined
}

/**
 * Format a reset instant in the reader's own locale, showing the date only
 * when the reset is not today.
 * @param iso - reset instant, ISO 8601.
 * @returns a short local time, or local date and time when it falls on another day.
 */
function formatReset(iso: string): string {
  const instant = new Date(iso)
  const now = new Date()
  const sameDay = instant.getFullYear() === now.getFullYear()
    && instant.getMonth() === now.getMonth()
    && instant.getDate() === now.getDate()
  return new Intl.DateTimeFormat(undefined, sameDay
    ? { hour: '2-digit', minute: '2-digit' }
    : { month: 'numeric', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(instant)
}

/**
 * Format a fetch instant as a local clock time.
 * @param iso - fetch instant, ISO 8601.
 * @returns the local hour and minute.
 */
function formatUpdated(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

/**
 * Ring gauge over one window's remaining share.
 * @param props - remaining percent, rendered edge in pixels, and tone.
 * @returns the inline SVG.
 */
function Gauge({ remaining, size, tone }: { readonly remaining: number; readonly size: number; readonly tone?: 'warn' | 'exhausted' }) {
  return (
    <svg className={css.gauge} data-tone={tone} viewBox="0 0 14 14" width={size} height={size} aria-hidden>
      <circle className={css.track} cx="7" cy="7" r={RING_RADIUS} />
      <circle
        className={css.arc}
        cx="7"
        cy="7"
        r={RING_RADIUS}
        strokeDasharray={`${RING_CIRCUMFERENCE * remaining / 100} ${RING_CIRCUMFERENCE}`}
        transform="rotate(-90 7 7)"
      />
    </svg>
  )
}

export function QuotaGauge({ useQuota, t, wide }: QuotaGaugeProps) {
  const { response, refreshing } = useQuota(snapshot => snapshot)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const anchorName = `--dsh-quota-${useId().replaceAll(':', '')}`
  const available = response?.ok === true
  useDismissOnOutsidePointer(rootRef, open && available, setOpen, panelRef)

  // A failure after the panel opened must not leave it anchored to a gauge that
  // no longer renders.
  useEffect(() => {
    if (!available && open) setOpen(false)
  }, [available, open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [open])

  if (response === undefined || !response.ok) return null

  const readings = WINDOWS.map(({ id, short }) => ({ id, short, percent: remainingOf(response.windows[id]) }))
  const tightest = readings.reduce((lowest, reading) => Math.min(lowest, reading.percent), 100)
  const tone = toneOf(tightest)
  const summary = {
    rolling: readings[0].percent,
    weekly: readings[1].percent,
    monthly: readings[2].percent,
  }
  const aria = t('gauge.aria', summary)

  return (
    <span ref={rootRef} className={css.root} style={{ anchorName }}>
      <Tooltip label={t('gauge.hint')} side="right" delayMs={200} disabled={open} portal>
        <button
          type="button"
          className={wide ? css.row : `${css.row} ${css.rail}`}
          aria-label={aria}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => { setOpen(!open) }}
        >
          <Gauge remaining={tightest} size={wide ? 16 : 18} tone={tone} />
          {wide && (
            <span className={css.readout}>
              {readings.map((reading, index) => (
                <span key={reading.id} className={css.reading}>
                  {index > 0 && <span className={css.separator} aria-hidden>·</span>}
                  <span className={css.short}>{t(reading.short)}</span>
                  <span className={css.percent} data-tone={toneOf(reading.percent)}>{`${reading.percent}%`}</span>
                </span>
              ))}
            </span>
          )}
        </button>
      </Tooltip>
      {open && createPortal(
        <div
          ref={panelRef}
          className={css.panel}
          style={{ positionAnchor: anchorName }}
          role="dialog"
          aria-label={t('panel.title')}
        >
          <div className={css.header}>
            <span className={css.title}>{t('panel.title')}</span>
            <span className={css.updated}>
              {refreshing ? t('panel.refreshing') : t('panel.updated', { time: formatUpdated(response.fetchedAt) })}
            </span>
          </div>
          {response.stale === true && (
            <div className={css.stale}>{t('panel.stale', { time: formatUpdated(response.fetchedAt) })}</div>
          )}
          <ul className={css.rows}>
            {WINDOWS.map(({ id, label }) => {
              const window = response.windows[id]
              const remaining = remainingOf(window)
              return (
                <li key={id} className={css.entry}>
                  <div className={css.entryHead}>
                    <span className={css.entryLabel}>{t(label)}</span>
                    <span className={css.entryValue} data-tone={toneOf(remaining)}>
                      {t('panel.remaining', { percent: remaining })}
                    </span>
                  </div>
                  <div className={css.bar} aria-hidden>
                    <div className={css.barFill} data-tone={toneOf(remaining)} style={{ width: `${window.usedPercent}%` }} />
                  </div>
                  <div className={css.reset}>{t('panel.reset', { time: formatReset(window.resetsAt) })}</div>
                </li>
              )
            })}
          </ul>
        </div>,
        document.body,
      )}
    </span>
  )
}
