import { useEffect, useState } from 'react'
import { lstHours } from '../lib/astro'
import { useApp } from '../state/AppContext'
import { cx } from './ui'

const pad = (n: number) => String(n).padStart(2, '0')
function hms(ms: number, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(ms)
}
function hoursToHms(h: number): string {
  const s = Math.floor(h * 3600)
  return `${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
}
export const julianDate = (ms: number) => ms / 86400000 + 2440587.5

/** Ticks once a second without re-rendering the rest of the app. */
export function useClock(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return now
}

/** Live LOCAL / UTC / LST / JD readouts. */
export function MissionClock({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { tz, location } = useApp()
  const now = useClock()
  const items: [string, string, string?][] = [
    ['Local', hms(now, tz)],
    ['UTC', hms(now, 'UTC')],
    ['LST', hoursToHms(lstHours(now, location.lon)), 'Local sidereal time: the right ascension now crossing your meridian'],
    ['JD', julianDate(now).toFixed(4), 'Julian Date'],
  ]
  return (
    <div className={cx('flex items-stretch gap-0 divide-x divide-line', className)} role="timer" aria-label="Mission clock">
      {(compact ? items.slice(0, 3) : items).map(([k, v, title]) => (
        <div key={k} className={cx('flex min-w-0 flex-col justify-center px-3 first:pl-0 last:pr-0', k === 'JD' && !compact && 'max-[1499px]:hidden')} title={title}>
          <span className="label !text-[9.5px] leading-none">{k}</span>
          <span className="mono mt-1 text-[13.5px] font-semibold leading-none text-ink">{v}</span>
        </div>
      ))}
    </div>
  )
}
