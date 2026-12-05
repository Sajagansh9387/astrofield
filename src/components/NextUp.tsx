import { ChevronRight, Radar } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { fmtDate, tMinus } from '../lib/time'
import { CancelledError, rangeEvents, type EngineContext } from '../services/eventClient'
import { useApp } from '../state/AppContext'
import type { SkyEvent } from '../types'
import { Card, VerdictBadge } from './ui'

const DAY = 86400000
const SKIP = new Set(['Not Visible Here', 'Below Horizon'])

/** The next few notable sky events, from the same engine (and cache) as the Events tab. */
export function NextUp({ className }: { className?: string }) {
  const { location, tz, bortle, settings, db, now, setTab } = useApp()
  const hour = Math.floor(now / 3600000) * 3600000
  const ctx: EngineContext = useMemo(() => ({ loc: location, tz, bortle, hour12: settings.hour12 }), [location, tz, bortle, settings.hour12])
  const [events, setEvents] = useState<SkyEvent[] | null>(null)
  useEffect(() => {
    let cancelled = false
    rangeEvents(hour, hour + 60 * DAY, ctx, db)
      .then((list) => {
        if (cancelled) return
        setEvents(list.filter((e) => (e.highlight || e.category === 'eclipse' || e.id.startsWith('occ-')) && !SKIP.has(e.verdict ?? '') && e.time >= hour).slice(0, 4))
      })
      .catch((err) => !(err instanceof CancelledError) && !cancelled && setEvents([]))
    return () => {
      cancelled = true
    }
  }, [hour, ctx, db])

  return (
    <Card className={className} title="Next up · 60 days" icon={<Radar />} action={
      <button type="button" onClick={() => setTab('events')} className="flex min-h-9 items-center gap-0.5 rounded-lg px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-accent hover:bg-surface-2">
        All events <ChevronRight size={14} />
      </button>
    }>
      {events == null ? (
        <div className="flex flex-col gap-2" aria-hidden>
          <div className="skeleton h-10" />
          <div className="skeleton h-10" />
        </div>
      ) : events.length === 0 ? (
        <p className="text-sm text-muted">No highlights in the next 60 days — check the Events tab for the full list.</p>
      ) : (
        <ul className="stagger stagger-fast flex flex-col divide-y divide-line">
          {events.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
              <span className="mono w-16 shrink-0 text-[12px] font-semibold text-accent">{tMinus(e.time, now)}</span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-semibold leading-tight">{e.title}</span>
                <span className="mono block text-[11px] text-muted">{fmtDate(e.time, tz, 'long')}</span>
              </span>
              {e.verdict && <VerdictBadge verdict={e.verdict} />}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
