import { Cloud, CloudOff } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useApp } from '../state/AppContext'
import { fmtDate, keyNoon } from '../lib/time'
import { MoonIcon } from './MoonIcon'
import { SCORE_CLASSES, cx } from './ui'

/** 14-day "Best Nights Ahead" strip — tap a night to retarget the whole dashboard. */
export function ForecastStrip() {
  const { forecast, selectedKey, setSelectedKey, tz, fmt, location, tonight } = useApp()
  const ref = useRef<HTMLDivElement>(null)
  const bestKey = forecast.reduce((b, n) => (n.score > (forecast.find((x) => x.key === b)?.score ?? -1) ? n.key : b), forecast[0]?.key)

  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [selectedKey])

  return (
    <div ref={ref} className="stagger stagger-fast no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pt-2 pb-2">
      {forecast.map((n) => {
        const noon = keyNoon(n.key, tz)
        const c = SCORE_CLASSES[n.label]
        const active = n.key === selectedKey
        return (
          <button
            key={n.key}
            type="button"
            aria-pressed={active}
            onClick={() => setSelectedKey(n.key)}
            className={cx(
              'relative flex w-[92px] shrink-0 snap-center flex-col items-center gap-1 rounded-xl border px-2 py-2.5 transition-[transform,background-color,border-color,box-shadow] duration-300 active:scale-95',
              active ? 'panel-accent -translate-y-1 bg-surface-2' : 'border-line bg-surface-2/60 hover:border-line-strong',
            )}
          >
            {n.key === bestKey && <span className="anim-glow absolute -top-2 rounded-md bg-amber px-1.5 font-mono text-[9.5px] font-bold tracking-wider text-accent-ink">BEST</span>}
            <span className="label !text-[10px] !text-ink">{n.key === tonight ? 'Tonight' : fmtDate(noon, tz, 'weekday')}</span>
            <span className="text-[11px] text-faint">{fmtDate(noon, tz)}</span>
            <span key={n.score} className="anim-fade-in mono text-[24px] font-bold leading-none">{n.score}</span>
            <span className={cx('flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider', c.text)}>
              <span className={cx('h-1.5 w-1.5 rounded-full', c.bg)} aria-hidden />
              {n.label}
            </span>
            <span className="flex items-center gap-1 text-xs text-muted">
              {n.cloudAvg != null ? <Cloud size={12} /> : <CloudOff size={12} />}
              <span className="mono">{n.cloudAvg != null ? `${n.cloudAvg}%` : '—'}</span>
            </span>
            <MoonIcon phaseDeg={n.moonPhaseDeg} size={18} mirror={location.lat < 0} />
            <span className="mono text-[10px] leading-tight text-muted">{n.bestWindow ? `${fmt(n.bestWindow.start)}–${fmt(n.bestWindow.end)}` : 'no window'}</span>
          </button>
        )
      })}
    </div>
  )
}
