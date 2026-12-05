import { CalendarClock, CalendarPlus, ChevronRight, Database, ExternalLink, Eye, RefreshCw, Rocket, Star } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Card, Chip, Segmented, VerdictBadge, cx } from '../components/ui'
import { shareTextFile } from '../lib/export'
import { fmtAgo, fmtDate, fmtTime, keyNoon, tMinus, zonedParts } from '../lib/time'
import { openExternal } from '../services/appUpdater'
import { CancelledError, ctxKeyOf, dbKeyOf, eclipseEvents, rangeEvents, yearEvents, type EngineContext } from '../services/eventClient'
import { useApp } from '../state/AppContext'
import type { EventCategory, SkyEvent, Verdict } from '../types'

type Range = 'tonight' | 'month' | 'decade' | 'eclipses'

/** The timeline covers every year up to this one by default; it can be extended to MAX_YEAR. */
export const HORIZON_YEAR = 2036
const MAX_YEAR = 2050
const PAGE = 120
const DAY = 86400000

const CATS: { id: EventCategory; label: string; short: string; color: string }[] = [
  { id: 'eclipse', label: 'Eclipses & transits', short: 'Eclipse', color: 'var(--c-sun)' },
  { id: 'meteor', label: 'Meteor showers', short: 'Meteors', color: 'var(--c-meteor)' },
  { id: 'conjunction', label: 'Planets & occultations', short: 'Planets', color: 'var(--c-planet)' },
  { id: 'deepsky', label: 'Comets & deep sky', short: 'Deep sky', color: 'var(--c-dso)' },
  { id: 'moon', label: 'Moon, Earth & seasons', short: 'Moon · Earth', color: 'var(--c-moon)' },
  { id: 'mission', label: 'Space missions', short: 'Mission', color: 'var(--c-accent)' },
]
const CAT = Object.fromEntries(CATS.map((c) => [c.id, c])) as Record<EventCategory, (typeof CATS)[number]>

const SEEN: Verdict[] = ['Visible', 'Visible Tonight', 'Low Horizon', 'Check Finder Chart']

/** A one-event iCalendar file. */
function icsFor(e: SkyEvent): string {
  const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
  const short = e.activeFrom != null && e.activeTo != null && e.activeTo - e.activeFrom < 2 * DAY
  const start = short ? (e.activeFrom as number) : e.time
  const end = short ? (e.activeTo as number) : e.time + 3600000
  const day = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AstroField//Sky events//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${e.id.replace(/[^\w.-]/g, '')}@astrofield`,
    `DTSTAMP:${stamp(Date.now())}`,
    ...(e.approximate ? [`DTSTART;VALUE=DATE:${day(e.time)}`, `DTEND;VALUE=DATE:${day(e.time + DAY)}`] : [`DTSTART:${stamp(start)}`, `DTEND:${stamp(Math.max(end, start + 15 * 60000))}`]),
    `SUMMARY:${esc(e.title)}`,
    `DESCRIPTION:${esc([e.verdictDetail, e.description, e.link].filter(Boolean).join('\n\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(e.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  // Fold long lines at 74 characters as RFC 5545 asks.
  return lines.map((l) => l.match(/.{1,74}/g)?.join('\r\n ') ?? l).join('\r\n')
}

interface KeyDate {
  label: string
  match: (e: SkyEvent) => boolean
}
const KEY_DATES: KeyDate[] = [
  { label: 'Total lunar eclipse here', match: (e) => e.title.startsWith('Total Lunar') && (e.verdict === 'Visible' || e.verdict === 'Low Horizon') },
  { label: 'Solar eclipse here', match: (e) => e.title.includes('Solar Eclipse') && (e.verdict === 'Visible' || e.verdict === 'Low Horizon') },
  { label: 'Total solar eclipse · Earth', match: (e) => e.title.startsWith('Total Solar') },
  { label: 'Planet occultation here', match: (e) => /^occ-Moon-(Mercury|Venus|Mars|Jupiter|Saturn)-/.test(e.id) },
  { label: 'Mars opposition', match: (e) => e.id.startsWith('opp-Mars') },
  { label: 'Transit of Mercury', match: (e) => e.id.startsWith('transit-mercury') },
  { label: 'Supermoon', match: (e) => e.title.startsWith('Supermoon') },
  { label: 'Blue Moon', match: (e) => e.title.includes('Blue Moon') },
]

export function EventsTab() {
  const { location, tz, bortle, settings, now, tonight, forecast, db, sync, syncNow } = useApp()
  const [range, setRange] = useState<Range>('decade')
  const [cats, setCats] = useState<Set<EventCategory>>(new Set())
  const [highlightsOnly, setHighlightsOnly] = useState(false)
  const [seenOnly, setSeenOnly] = useState(false)
  const [syncMsg, setSyncMsg] = useState<string | null>(null)
  const thisYear = zonedParts(now, tz).year
  const hourNow = Math.floor(now / 3600000) * 3600000
  const [lastYear, setLastYear] = useState(Math.max(HORIZON_YEAR, thisYear))

  const ctx: EngineContext = useMemo(() => ({ loc: location, tz, bortle, hour12: settings.hour12 }), [location, tz, bortle, settings.hour12])
  const dataKey = `${ctxKeyOf(ctx)}#${dbKeyOf(db)}`
  const tonightNight = forecast[0]
  const tonightFrom = keyNoon(tonight, tz)
  const tonightTo = tonightFrom + DAY

  // --- Short ranges and the eclipse timeline: one list each. -------------------------------------
  const [list, setList] = useState<{ key: string; events: SkyEvent[] } | null>(null)
  const listKey = `${range}|${dataKey}|${range === 'tonight' ? tonightFrom : range === 'month' ? hourNow : thisYear}`
  useEffect(() => {
    if (range === 'decade') return
    let cancelled = false
    const p = range === 'tonight' ? rangeEvents(tonightFrom, tonightTo, ctx, db) : range === 'month' ? rangeEvents(hourNow - 6 * 3600000, hourNow + 30 * DAY, ctx, db) : eclipseEvents(thisYear, MAX_YEAR, ctx)
    p.then((events) => !cancelled && setList({ key: listKey, events })).catch((err) => {
      if (!cancelled && !(err instanceof CancelledError)) setList({ key: listKey, events: [] })
    })
    return () => {
      cancelled = true
    }
  }, [range, listKey, ctx, db, tonightFrom, tonightTo, hourNow, thisYear])

  // --- The multi-year timeline: years stream in from the worker one by one. ----------------------
  const [loaded, setLoaded] = useState<{ key: string; years: Record<number, SkyEvent[]> }>({ key: '', years: {} })
  const yearMap = loaded.key === dataKey ? loaded.years : {}
  const timelineYears = useMemo(() => Array.from({ length: lastYear - thisYear + 1 }, (_, i) => thisYear + i), [thisYear, lastYear])
  useEffect(() => {
    if (range !== 'decade') return
    let cancelled = false
    for (const y of timelineYears) {
      yearEvents(y, ctx, db)
        .then((ev) => {
          if (!cancelled) setLoaded((s) => ({ key: dataKey, years: { ...(s.key === dataKey ? s.years : {}), [y]: ev } }))
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [range, timelineYears, ctx, db, dataKey])

  const decorate = useMemo(() => {
    return (e: SkyEvent): SkyEvent => {
      // "Visible Tonight" only when the event itself happens tonight (or, in the Tonight view, is active tonight).
      const activeTonight = range === 'tonight' && tonightNight?.sunset != null && tonightNight.sunrise != null && (e.activeFrom ?? e.time) <= tonightNight.sunrise && (e.activeTo ?? e.time) >= tonightNight.sunset
      const v: Verdict | null = e.verdict === 'Visible' && (activeTonight || (e.time >= tonightFrom && e.time < tonightTo)) ? 'Visible Tonight' : e.verdict
      return v === e.verdict ? e : { ...e, verdict: v }
    }
  }, [range, tonightNight, tonightFrom, tonightTo])

  const passes = useMemo(() => {
    return (e: SkyEvent) => (cats.size === 0 || cats.has(e.category)) && (!highlightsOnly || !!e.highlight) && (!seenOnly || (e.verdict != null && SEEN.includes(e.verdict)))
  }, [cats, highlightsOnly, seenOnly])

  const cutoff = hourNow - 6 * 3600000
  const sections = useMemo(() => {
    if (range !== 'decade') return []
    return timelineYears.map((year) => {
      const raw = yearMap[year]
      const all = raw ? raw.filter((e) => e.time >= cutoff || (e.activeTo ?? 0) >= hourNow) : null
      return { year, all, items: all ? all.filter(passes).map(decorate) : null }
    })
  }, [range, timelineYears, yearMap, cutoff, hourNow, passes, decorate])

  const shortList = useMemo(() => (range === 'decade' || !list || list.key !== listKey ? null : list.events.filter(passes).map(decorate)), [range, list, listKey, passes, decorate])

  // --- Progressive rendering, year jumps and "key dates" jumps. -----------------------------------
  const [limit, setLimit] = useState(PAGE)
  const [jump, setJump] = useState<{ year: number; id?: string } | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => setLimit(PAGE), [range, cats, highlightsOnly, seenOnly, dataKey])
  const sentinel = useRef<HTMLDivElement>(null)

  const totalShown = sections.reduce((n, s) => n + (s.items?.length ?? 0), 0)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    // Re-observed whenever the page grows, so a sentinel that is still on screen asks for the next page.
    const io = new IntersectionObserver((entries) => entries.some((x) => x.isIntersecting) && setLimit((l) => (l < totalShown ? l + PAGE : l)), { rootMargin: '900px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [range, totalShown, limit])

  useEffect(() => {
    if (!jump) return
    const sec = sections.find((s) => s.year === jump.year)
    if (!sec?.items) return // still computing — wait for it
    const before = sections.filter((s) => s.year < jump.year).reduce((n, s) => n + (s.items?.length ?? 0), 0)
    const inYear = jump.id ? Math.max(0, sec.items.findIndex((e) => e.id === jump.id)) : 0
    if (limit < before + inYear + 40) {
      setLimit(before + inYear + PAGE)
      return
    }
    const target = jump.id ? `ev-${jump.id}` : `yr-${jump.year}`
    if (!document.getElementById(target)) return
    // Jump instantly: cards use content-visibility, so a smooth scroll past them would drift as they
    // render at their real height. Re-aim for a few frames until the layout around the target settles.
    let frames = 0
    const aim = () => {
      document.getElementById(target)?.scrollIntoView({ behavior: 'auto', block: jump.id ? 'center' : 'start' })
      if (++frames < 4) requestAnimationFrame(aim)
    }
    aim()
    if (jump.id) setFlash(jump.id)
    setJump(null)
  }, [jump, sections, limit])

  useEffect(() => {
    if (!flash) return
    const id = setTimeout(() => setFlash(null), 2200)
    return () => clearTimeout(id)
  }, [flash])

  const jumpToYear = (year: number) => {
    void yearEvents(year, ctx, db, true).catch(() => {})
    setJump({ year })
  }
  const jumpToEvent = (e: SkyEvent) => {
    if (!passes(e)) {
      setCats(new Set())
      setHighlightsOnly(false)
      setSeenOnly(false)
    }
    setJump({ year: new Date(e.time).getUTCFullYear(), id: e.id })
  }

  const loadedCount = timelineYears.filter((y) => yearMap[y]).length
  const computing = timelineYears.find((y) => !yearMap[y])
  const totalEvents = sections.reduce((n, s) => n + (s.all?.length ?? 0), 0)

  const keyDates = useMemo(() => {
    if (range !== 'decade') return []
    const flat = sections.flatMap((s) => s.all ?? [])
    return KEY_DATES.map((k) => ({ ...k, event: flat.find(k.match) ?? null }))
  }, [range, sections])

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

  // Render budget for the timeline: whole years until the budget runs out.
  let budget = limit
  let cut = false

  return (
    <div className="flex flex-col gap-4 land:grid land:grid-cols-[minmax(330px,400px)_minmax(0,1fr)] land:items-start land:gap-5">
      <aside className="stagger flex flex-col gap-4 no-scrollbar land:sticky land:top-0 land:max-h-[calc(100dvh-60px-var(--safe-top)-2rem)] land:overflow-y-auto land:pb-2">
        <Card>
          <div className="flex items-center gap-3">
            <Database size={20} className="shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <span className={cx('h-2 w-2 rounded-full', sync.lastError && !sync.syncedAt ? 'bg-danger' : sync.syncedAt ? 'bg-prime' : 'bg-fair')} aria-hidden />
                {sync.syncing ? 'Syncing…' : sync.syncedAt ? `Synced ${fmtAgo(sync.syncedAt)}` : 'Offline data (not synced yet)'}
              </p>
              <p className="mono truncate text-[11px] text-muted">
                DB v{db.dataVersion} · {db.events.length} curated · {db.deepSky.length} objects
                {sync.lastError && ` · ${sync.lastError}`}
              </p>
            </div>
            <Button size="sm" onClick={() => void doSync()} disabled={sync.syncing}>
              <RefreshCw size={16} className={cx(sync.syncing && 'animate-spin')} /> Sync
            </Button>
          </div>
          {syncMsg && <p className="anim-fade-up mt-2 text-xs text-muted">{syncMsg}</p>}
        </Card>

        <Card className="!pb-3">
          <p className="label mb-2.5 hidden land:block">Range</p>
          <Segmented<Range>
            value={range}
            onChange={setRange}
            options={[
              { value: 'tonight', label: 'Tonight' },
              { value: 'month', label: '30 Days' },
              { value: 'decade', label: `To ${lastYear}` },
              { value: 'eclipses', label: 'Eclipses' },
            ]}
          />
          {range === 'decade' && (
            <div className="anim-fade-up mt-3">
              <p className="label mb-1.5">Jump to year</p>
              <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 land:mx-0 land:grid land:grid-cols-6 land:px-0">
                {timelineYears.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => jumpToYear(y)}
                    className={cx(
                      'mono relative min-h-9 shrink-0 overflow-hidden rounded-lg border px-2.5 text-[12px] font-semibold land:px-0 transition-colors duration-200 active:scale-95',
                      yearMap[y] ? 'border-line bg-surface-2 text-ink hover:border-accent/60' : 'border-line/60 text-faint',
                      jump?.year === y && 'border-accent text-accent',
                    )}
                  >
                    {y}
                    {!yearMap[y] && <span className="scanbar absolute inset-x-0 bottom-0 h-0.5" aria-hidden />}
                  </button>
                ))}
                {lastYear < MAX_YEAR && (
                  <button type="button" onClick={() => setLastYear(Math.min(MAX_YEAR, lastYear + 5))} className="mono min-h-9 shrink-0 rounded-lg border px-2.5 land:px-0 border-dashed border-line-strong text-[11px] text-muted hover:text-accent" aria-label={`Extend the timeline to ${Math.min(MAX_YEAR, lastYear + 5)}`}>
                    +5 y
                  </button>
                )}
              </div>
            </div>
          )}
          {range === 'eclipses' && <p className="anim-fade-up mt-2 text-xs text-muted">Every lunar & solar eclipse and transit of Mercury from {thisYear} to {MAX_YEAR}, with local visibility.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip active={highlightsOnly} onClick={() => setHighlightsOnly(!highlightsOnly)} className="flex items-center gap-1.5">
              <Star size={13} className={cx('text-amber', highlightsOnly && 'fill-amber')} /> Highlights only
            </Chip>
            <Chip active={seenOnly} onClick={() => setSeenOnly(!seenOnly)} className="flex items-center gap-1.5" >
              <Eye size={14} /> Visible here
            </Chip>
          </div>
        </Card>

        <Card title="Categories" className="!pb-3">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 land:mx-0 land:flex-wrap land:px-0">
            <Chip active={cats.size === 0} onClick={() => setCats(new Set())}>
              All
            </Chip>
            {CATS.map((c) => (
              <Chip key={c.id} active={cats.has(c.id)} onClick={() => toggleCat(c.id)} className="flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
                {c.label}
              </Chip>
            ))}
          </div>
        </Card>

        {range === 'decade' && (
          <Card hud title={`Key dates to ${lastYear}`} className="hidden land:block">
            <KeyDates items={keyDates} now={now} tz={tz} pending={computing} onPick={jumpToEvent} />
          </Card>
        )}
      </aside>

      <section className="flex min-w-0 flex-col gap-3" aria-label="Events">
        {range === 'decade' && (
          <div className="sticky top-0 z-20 -mt-1">
          <div className="panel flex items-center gap-3 px-3 py-2 backdrop-blur-md [background:color-mix(in_srgb,var(--c-surface)_88%,transparent)]">
            <div className="min-w-0 flex-1">
              <p className="label flex items-center gap-2">
                {computing ? (
                  <>
                    <RefreshCw size={11} className="animate-spin text-accent" /> Computing ephemerides · {computing}
                  </>
                ) : (
                  <>Timeline complete · {thisYear}–{lastYear}</>
                )}
              </p>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={timelineYears.length} aria-valuenow={loadedCount} aria-label="Years computed">
                <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(loadedCount / timelineYears.length) * 100}%` }} />
              </div>
            </div>
            <p className="mono shrink-0 text-right text-[11px] leading-tight text-muted">
              <span className="text-[15px] font-semibold text-ink">{totalEvents.toLocaleString()}</span> events
              <br />
              {loadedCount}/{timelineYears.length} years
            </p>
          </div>
          </div>
        )}

        {range === 'decade' && (
          <details className="panel group land:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
              Key dates to {lastYear}
              <ChevronRight size={16} className="transition-transform group-open:rotate-90" />
            </summary>
            <div className="px-4 pb-4">
              <KeyDates items={keyDates} now={now} tz={tz} pending={computing} onPick={jumpToEvent} />
            </div>
          </details>
        )}

        {range !== 'decade' &&
          (shortList == null ? (
            <Card>
              <p className="flex items-center gap-2 text-sm text-muted">
                <RefreshCw size={16} className="animate-spin" /> Computing ephemerides for {location.name}…
              </p>
            </Card>
          ) : shortList.length === 0 ? (
            <Card>
              <p className="text-sm text-muted">No events match these filters.</p>
            </Card>
          ) : (
            <MonthGroups events={shortList} tz={tz} flash={flash} />
          ))}

        {range === 'decade' &&
          sections.map((s) => {
            if (cut) return null
            if (budget <= 0) {
              cut = true
              return null
            }
            if (!s.items) {
              return (
                <div key={s.year} id={`yr-${s.year}`} className="panel flex scroll-mt-16 items-center gap-3 p-4">
                  <span className="mono text-2xl font-bold text-faint">{s.year}</span>
                  <span className="label flex-1">Computing {s.year === computing ? 'now' : 'queued'}…</span>
                  <span className="scanbar h-1 w-24 rounded-full" aria-hidden />
                </div>
              )
            }
            const shown = s.items.slice(0, budget)
            budget -= s.items.length
            if (shown.length < s.items.length) cut = true
            const all = s.all ?? []
            return (
              <div key={s.year} id={`yr-${s.year}`} className="flex scroll-mt-16 flex-col gap-2">
                <YearHeader year={s.year} all={all} shown={s.items.length} />
                {s.items.length === 0 ? <p className="px-1 text-sm text-muted">No events match these filters in {s.year}.</p> : <MonthGroups events={shown} tz={tz} flash={flash} stickyTop="top-[52px]" />}
              </div>
            )
          })}
        {range === 'decade' && (
          <div ref={sentinel} className="flex min-h-12 items-center justify-center">
            {!cut && !computing && lastYear < MAX_YEAR && (
              <Button onClick={() => setLastYear(Math.min(MAX_YEAR, lastYear + 5))}>
                Extend timeline to {Math.min(MAX_YEAR, lastYear + 5)} <ChevronRight size={16} />
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

function YearHeader({ year, all, shown }: { year: number; all: SkyEvent[]; shown: number }) {
  const eclipses = all.filter((e) => e.category === 'eclipse').length
  const highlights = all.filter((e) => e.highlight).length
  const visible = all.filter((e) => e.verdict === 'Visible').length
  return (
    <header className="hud panel-accent panel mt-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-4 py-3">
      <div>
        <p className="label">Year</p>
        <h2 className="mono text-[28px] font-bold leading-none tracking-tight">{year}</h2>
      </div>
      <dl className="mono flex gap-4 text-right text-[11px] text-muted [&_dd]:text-[15px] [&_dd]:font-semibold [&_dd]:text-ink">
        <div>
          <dd>{shown}</dd>
          <dt>shown</dt>
        </div>
        <div>
          <dd>{visible}</dd>
          <dt>visible</dt>
        </div>
        <div>
          <dd>{eclipses}</dd>
          <dt>eclipses</dt>
        </div>
        <div>
          <dd className="!text-amber">{highlights}</dd>
          <dt>highlights</dt>
        </div>
      </dl>
    </header>
  )
}

function MonthGroups({ events, tz, flash, stickyTop = 'top-0' }: { events: SkyEvent[]; tz: string; flash: string | null; stickyTop?: string }) {
  const groups: { key: string; label: string; items: SkyEvent[] }[] = []
  for (const e of events) {
    const p = zonedParts(e.time, tz)
    const key = `${p.year}-${p.month}`
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(e)
    else groups.push({ key, label: fmtDate(e.time, tz, 'year').replace(/^\d+\s/, ''), items: [e] })
  }
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="flex flex-col gap-2">
          <h3 className={cx('label sticky z-10 -mx-1 flex items-center gap-2 px-1 py-1.5 backdrop-blur-sm [background:color-mix(in_srgb,var(--c-bg)_80%,transparent)]', stickyTop)}>
            <span className="h-px w-3 bg-accent" aria-hidden />
            {g.label}
            <span className="text-faint">· {g.items.length}</span>
          </h3>
          <div className="grid gap-2 land-xl:grid-cols-2">
            {g.items.map((e) => (
              <EventCard key={e.id} e={e} flash={flash === e.id} />
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

function KeyDates({ items, now, tz, pending, onPick }: { items: (KeyDate & { event: SkyEvent | null })[]; now: number; tz: string; pending?: number; onPick: (e: SkyEvent) => void }) {
  return (
    <ul className="-mx-1 flex flex-col">
      {items.map((k) => (
        <li key={k.label}>
          <button
            type="button"
            disabled={!k.event}
            onClick={() => k.event && onPick(k.event)}
            className="flex min-h-12 w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-surface-2 disabled:hover:bg-transparent"
          >
            <span className="min-w-0 flex-1">
              <span className="label block">{k.label}</span>
              <span className={cx('block truncate text-sm', k.event ? 'font-medium' : 'text-faint')}>{k.event ? fmtDate(k.event.time, tz, 'year') : pending ? `scanning… ${pending}` : 'none in range'}</span>
            </span>
            {k.event && <span className="mono shrink-0 text-[12px] font-semibold text-accent">{tMinus(k.event.time, now)}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function EventCard({ e, flash }: { e: SkyEvent; flash: boolean }) {
  const { tz, settings, now } = useApp()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => {
    if (flash) setOpen(true)
  }, [flash])
  const ongoing = e.activeFrom != null && e.activeTo != null && now >= e.activeFrom && now <= e.activeTo && Math.abs(e.time - now) > 3600000
  const cat = CAT[e.category]
  const p = zonedParts(e.time, tz)
  const addToCalendar = async () => {
    try {
      setNote(await shareTextFile(`${e.title.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 48)}.ics`, icsFor(e), 'text/calendar', 'Add to calendar'))
    } catch (err) {
      setNote(`Could not export: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return (
    <article id={`ev-${e.id}`} className={cx('panel cv-auto scroll-mt-28 transition-shadow duration-500', e.highlight && 'panel-accent', flash && 'ring-2 ring-accent')}>
      <button type="button" className="flex w-full gap-3 p-3 text-left transition-transform duration-150 active:scale-[0.99]" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="flex w-12 shrink-0 flex-col items-center self-start rounded-[10px] border border-line bg-surface-2 py-1.5" style={{ boxShadow: `inset 0 2px 0 ${cat.color}` }}>
          <span className="mono text-[9.5px] uppercase tracking-wider text-muted">{fmtDate(e.time, tz, 'weekday')}</span>
          <span className="mono text-xl font-bold leading-none">{String(p.day).padStart(2, '0')}</span>
          <span className="mono text-[9.5px] uppercase tracking-wider text-muted">{fmtDate(e.time, tz).split(' ')[1]}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: cat.color }} aria-hidden />
              <span className="truncate">{cat.short}</span>
              {e.source === 'database' && <span className="rounded border border-line px-1 text-[9px] tracking-wider">Live DB</span>}
            </span>
            <span className="mono shrink-0 text-[11px] font-semibold text-accent">{tMinus(e.time, now)}</span>
          </div>
          <h4 className="mt-0.5 font-semibold leading-tight">
            {e.highlight && <Star size={13} className="mr-1 inline -translate-y-0.5 fill-amber text-amber" aria-label="Highlight" />}
            {e.category === 'mission' && <Rocket size={13} className="mr-1 inline -translate-y-0.5 text-muted" />}
            {e.title}
          </h4>
          <p className="mono mt-0.5 flex items-center gap-1 text-[11px] text-muted">
            <CalendarClock size={12} />
            {e.approximate ? `~${fmtDate(e.time, tz, 'year')} (approx.)` : `${fmtDate(e.time, tz, 'year')} · ${fmtTime(e.time, tz, settings.hour12)}`}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {e.verdict && <VerdictBadge verdict={e.verdict} />}
            {ongoing && (
              <span className="tint-accent flex items-center gap-1 rounded-md border border-accent/60 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                <span className="status-light h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                Active now
              </span>
            )}
          </div>
          {e.verdictDetail && <p className="mt-1 text-xs leading-snug text-muted">{e.verdictDetail}</p>}
          <p className={cx('mt-1.5 text-sm leading-snug', !open && 'line-clamp-2')}>{e.description}</p>
        </div>
      </button>
      {open && (
        <div className="anim-fade-up flex flex-wrap items-center gap-2 px-3 pb-3">
          <Button size="sm" onClick={() => void addToCalendar()}>
            <CalendarPlus size={14} /> Add to calendar
          </Button>
          {e.link && (
            <Button size="sm" onClick={() => void openExternal(e.link as string)}>
              <ExternalLink size={14} /> More info
            </Button>
          )}
          {note && <span className="text-xs text-muted">{note}</span>}
        </div>
      )}
    </article>
  )
}
