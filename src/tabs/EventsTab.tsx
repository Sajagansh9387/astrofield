import { CalendarClock, Database, ExternalLink, RefreshCw, Rocket, Star } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, Card, Chip, Segmented, VerdictBadge, cx } from '../components/ui'
import { eclipseTimeline, eventsForRange, idle, type EngineContext } from '../services/eventDatabase'
import { openExternal } from '../services/appUpdater'
import { fmtAgo, fmtCountdown, fmtDate, fmtTime, keyNoon, zonedParts, zonedToUtc } from '../lib/time'
import { useApp } from '../state/AppContext'
import type { EventCategory, SkyEvent, Verdict } from '../types'

type Range = 'tonight' | 'month' | 'year' | 'far'
type FarMode = 'year' | 'eclipses'

const CATS: { id: EventCategory; label: string }[] = [
  { id: 'eclipse', label: 'Eclipses' },
  { id: 'meteor', label: 'Meteor Showers' },
  { id: 'conjunction', label: 'Conjunctions & Oppositions' },
  { id: 'deepsky', label: 'Comets & Deep Sky' },
  { id: 'moon', label: 'Moon & Seasons' },
  { id: 'mission', label: 'Space Missions' },
]

export function EventsTab() {
  const { location, tz, bortle, settings, now, tonight, forecast, db, sync, syncNow } = useApp()
  const [range, setRange] = useState<Range>('month')
  const [cats, setCats] = useState<Set<EventCategory>>(new Set())
  const thisYear = zonedParts(now, tz).year
  const [farYear, setFarYear] = useState(Math.max(2027, thisYear + 1))
  const [farMode, setFarMode] = useState<FarMode>('year')
  const [highlightsOnly, setHighlightsOnly] = useState(false)
  const [events, setEvents] = useState<SkyEvent[] | null>(null)
  const [syncMsg, setSyncMsg] = useState<string | null>(null)

  const ctx: EngineContext = useMemo(() => ({ loc: location, tz, bortle, hour12: settings.hour12 }), [location, tz, bortle, settings.hour12])
  const tonightNight = forecast[0]
  const tonightFrom = keyNoon(tonight, tz)
  const tonightTo = tonightFrom + 24 * 3600000

  useEffect(() => {
    let cancelled = false
    setEvents(null)
    ;(async () => {
      await idle()
      let list: SkyEvent[]
      if (range === 'tonight') list = eventsForRange(tonightFrom, tonightTo, ctx, db)
      else if (range === 'month') list = eventsForRange(now - 6 * 3600000, now + 30 * 86400000, ctx, db)
      else if (range === 'year') list = eventsForRange(now - 6 * 3600000, zonedToUtc(thisYear + 1, 1, 1, 0, 0, tz), ctx, db)
      else if (farMode === 'eclipses') list = eclipseTimeline(Math.max(2027, thisYear + 1), 2050, ctx)
      else list = eventsForRange(Date.UTC(farYear, 0, 1), Date.UTC(farYear + 1, 0, 1), ctx, db)
      if (!cancelled) setEvents(list)
    })()
    return () => {
      cancelled = true
    }
  }, [range, farYear, farMode, ctx, db, tonightFrom, tonightTo, thisYear, tz, now])

  const shown = useMemo(() => {
    if (!events) return null
    return events
      .filter((e) => cats.size === 0 || cats.has(e.category))
      .filter((e) => !(range === 'far' && farMode === 'year' && highlightsOnly) || e.highlight)
      .map((e) => {
        // "Visible Tonight" only when the event itself happens tonight (or, in the Tonight view, is active tonight).
        const activeTonight = range === 'tonight' && tonightNight?.sunset != null && tonightNight.sunrise != null && (e.activeFrom ?? e.time) <= tonightNight.sunrise && (e.activeTo ?? e.time) >= tonightNight.sunset
        const v: Verdict | null = e.verdict === 'Visible' && (activeTonight || (e.time >= tonightFrom && e.time < tonightTo)) ? 'Visible Tonight' : e.verdict
        return { ...e, verdict: v }
      })
  }, [events, cats, range, farMode, highlightsOnly, tonightNight, tonightFrom, tonightTo])

  const groups = useMemo(() => {
    const g: { label: string; items: SkyEvent[] }[] = []
    for (const e of shown ?? []) {
      const label = fmtDate(e.time, tz, 'year').replace(/^\d+\s/, '')
      const last = g[g.length - 1]
      if (last && last.label === label) last.items.push(e)
      else g.push({ label, items: [e] })
    }
    return g
  }, [shown, tz])

  const toggleCat = (c: EventCategory) => {
    const next = new Set(cats)
    if (next.has(c)) next.delete(c)
    else next.add(c)
    setCats(next)
  }

  const doSync = async () => {
    setSyncMsg(null)
    const r = await syncNow()
    setSyncMsg(r.ok ? `Synced: ${r.added} new, ${r.updated} updated (v${r.dataVersion})` : `Sync failed: ${r.error}`)
  }

  const years = Array.from({ length: 2050 - Math.max(2027, thisYear + 1) + 1 }, (_, i) => Math.max(2027, thisYear + 1) + i)

  return (
    <div className="stagger flex flex-col gap-4">
      <Card>
        <div className="flex items-center gap-3">
          <Database size={20} className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <span className={cx('h-2 w-2 rounded-full', sync.lastError && !sync.syncedAt ? 'bg-danger' : sync.syncedAt ? 'bg-prime' : 'bg-fair')} aria-hidden />
              {sync.syncing ? 'Syncing…' : sync.syncedAt ? `Synced ${fmtAgo(sync.syncedAt)}` : 'Not synced yet (offline data)'}
            </p>
            <p className="truncate text-xs text-muted">
              Database v{db.dataVersion} · {db.events.length} events · {db.deepSky.length} objects
              {sync.lastError && ` · last error: ${sync.lastError}`}
            </p>
          </div>
          <Button size="sm" onClick={() => void doSync()} disabled={sync.syncing}>
            <RefreshCw size={16} className={cx(sync.syncing && 'animate-spin')} /> Sync now
          </Button>
        </div>
        {syncMsg && <p className="mt-2 text-xs text-muted">{syncMsg}</p>}
      </Card>

      <Segmented<Range>
        value={range}
        onChange={setRange}
        options={[
          { value: 'tonight', label: 'Tonight' },
          { value: 'month', label: '30 Days' },
          { value: 'year', label: 'This Year' },
          { value: 'far', label: 'Far Future' },
        ]}
      />

      {range === 'far' && (
        <Card>
          <Segmented<FarMode>
            value={farMode}
            onChange={setFarMode}
            options={[
              { value: 'year', label: 'Year by year' },
              { value: 'eclipses', label: `Eclipse timeline → 2050` },
            ]}
          />
          {farMode === 'year' && (
            <>
              <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
                {years.map((y) => (
                  <Chip key={y} active={y === farYear} onClick={() => setFarYear(y)}>
                    {y}
                  </Chip>
                ))}
              </div>
              <label className="mt-3 flex min-h-11 items-center justify-between gap-3 text-sm">
                <span>Highlights only (total eclipses, Mars oppositions, supermoons…)</span>
                <input type="checkbox" className="h-6 w-6" checked={highlightsOnly} onChange={(e) => setHighlightsOnly(e.target.checked)} />
              </label>
            </>
          )}
        </Card>
      )}

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        <Chip active={cats.size === 0} onClick={() => setCats(new Set())}>
          All
        </Chip>
        {CATS.map((c) => (
          <Chip key={c.id} active={cats.has(c.id)} onClick={() => toggleCat(c.id)}>
            {c.label}
          </Chip>
        ))}
      </div>

      {shown == null ? (
        <Card>
          <p className="flex items-center gap-2 text-sm text-muted">
            <RefreshCw size={16} className="animate-spin" /> Computing ephemerides for {location.name}…
          </p>
        </Card>
      ) : shown.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">No events match these filters.</p>
        </Card>
      ) : (
        groups.map((g) => (
          <section key={g.label} className="stagger stagger-fast flex flex-col gap-2">
            <h3 className="sticky top-0 z-10 bg-bg px-1 py-1 text-xs font-semibold uppercase tracking-wider text-muted">{g.label}</h3>
            {g.items.map((e) => (
              <EventCard key={e.id} e={e} />
            ))}
          </section>
        ))
      )}
    </div>
  )
}

function EventCard({ e }: { e: SkyEvent }) {
  const { tz, settings, now } = useApp()
  const [open, setOpen] = useState(false)
  const ongoing = e.activeFrom != null && e.activeTo != null && now >= e.activeFrom && now <= e.activeTo && Math.abs(e.time - now) > 3600000
  return (
    <article className={cx('rounded-2xl border bg-surface', e.highlight ? 'border-accent' : 'border-line')}>
      <button type="button" className="flex w-full gap-3 p-3 text-left transition-transform duration-150 active:scale-[0.985]" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-surface-2 py-1.5">
          <span className="text-[10px] uppercase text-muted">{fmtDate(e.time, tz, 'weekday')}</span>
          <span className="tabular text-xl font-bold leading-none">{zonedParts(e.time, tz).day}</span>
          <span className="text-[10px] uppercase text-muted">{fmtDate(e.time, tz).split(' ')[1]}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className="font-semibold leading-tight">
              {e.highlight && <Star size={13} className="mr-1 inline -translate-y-0.5 text-accent" aria-label="Highlight" />}
              {e.category === 'mission' && <Rocket size={13} className="mr-1 inline -translate-y-0.5 text-muted" />}
              {e.title}
            </h4>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="tabular rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">{fmtCountdown(e.time, now)}</span>
              {ongoing && (
                <span className="flex items-center gap-1 rounded-full border border-accent px-2 py-0.5 text-[10px] font-semibold text-accent">
                  <span className="animate-pulse-soft h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                  Active now
                </span>
              )}
            </span>
          </div>
          <p className="tabular mt-0.5 flex items-center gap-1 text-xs text-muted">
            <CalendarClock size={12} />
            {e.approximate ? `~${fmtDate(e.time, tz, 'year')} (approx.)` : `${fmtDate(e.time, tz, 'year')} · ${fmtTime(e.time, tz, settings.hour12)}`}
            {e.source === 'database' && <span className="ml-1 rounded bg-surface-2 px-1 text-[10px]">Live DB</span>}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{e.verdict && <VerdictBadge verdict={e.verdict} />}</div>
          {e.verdictDetail && <p className="mt-1 text-xs leading-snug text-muted">{e.verdictDetail}</p>}
          <p className={cx('mt-1.5 text-sm leading-snug', !open && 'line-clamp-2')}>{e.description}</p>
        </div>
      </button>
      {open && e.link && (
        <div className="anim-fade-up px-3 pb-3">
          <Button size="sm" onClick={() => void openExternal(e.link as string)}>
            <ExternalLink size={14} /> More info
          </Button>
        </div>
      )}
    </article>
  )
}
