import * as A from 'astronomy-engine'
import { ChevronDown, Clock, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { SkyDome, type DomeObject, type DomeStar } from '../components/SkyDome'
import { Button, Card, Chip, Segmented, cx } from '../components/ui'
import { ASTERISMS } from '../data/stars'
import { BODY, PLANETS, altAz, bodyPosition, bodyRiseTransitSet, fixedRiseTransitSet, fmtDirection, lstHours, makeObserver, moonState, type PlanetName, type RiseTransitSet } from '../lib/astro'
import type { RankedTarget } from '../lib/targets'
import { fmtDate, keyNoon } from '../lib/time'
import { useApp } from '../state/AppContext'
import { useTargets } from '../state/useTargets'

type Facing = 'N' | 'E' | 'S' | 'W'
const FACING_AZ: Record<Facing, number> = { N: 0, E: 90, S: 180, W: 270 }
type ListFilter = 'all' | 'planets' | 'messier' | 'ngc' | 'up'

interface Entry {
  id: string
  label: string
  type: string
  mag: number | null
  kind: 'planet' | 'moon' | 'dso'
  ra?: number
  dec?: number
  hop?: string
  catalog?: string
}

export function SkyMapTab() {
  const { selectedNight: night, location, tz, fmt, db, skyFocus, setSkyFocus, now, quickLog } = useApp()
  const targets = useTargets(night)
  const [facing, setFacing] = useState<Facing>(location.lat >= 0 ? 'S' : 'N')
  const [selected, setSelected] = useState<string | null>(skyFocus)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ListFilter>('all')
  const [showAll, setShowAll] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const start = night?.sunset ?? night?.darkStart ?? now
  const end = night?.sunrise ?? night?.darkEnd ?? now + 12 * 3600000
  const defaultT = now >= start && now <= end ? now : night?.bestWindow?.start ?? night?.darkStart ?? start
  const [t, setT] = useState(defaultT)
  const nightKey = night?.key
  useEffect(() => setT(defaultT), [nightKey]) // reset the scrubber when another night is picked
  useEffect(() => {
    if (skyFocus) {
      setSelected(skyFocus)
      const ft = targets?.all.find((x) => x.id === skyFocus)?.peakTime
      if (ft) setT(ft)
      setSkyFocus(null)
    }
  }, [skyFocus, setSkyFocus, targets])

  const obs = useMemo(() => makeObserver(location), [location])
  const ranked = useMemo(() => new Map((targets?.all ?? []).map((x) => [x.id, x])), [targets])

  const entries: Entry[] = useMemo(
    () => [
      ...PLANETS.map((p) => ({ id: p, label: p, type: 'Planet', mag: null, kind: 'planet' as const })),
      { id: 'Moon', label: 'The Moon', type: 'Moon', mag: -12, kind: 'moon' as const },
      ...db.deepSky.map((o) => ({ id: o.id, label: o.name !== o.id ? `${o.id} · ${o.name}` : o.id, type: o.type, mag: o.mag, kind: 'dso' as const, ra: o.ra, dec: o.dec, hop: o.hop, catalog: o.catalog })),
    ],
    [db.deepSky],
  )

  // Positions at the scrubbed time.
  const positions = useMemo(() => {
    const out = new Map<string, { alt: number; az: number }>()
    if (!targets) return out
    const lst = lstHours(t, location.lon)
    for (const p of PLANETS) out.set(p, bodyPosition(BODY[p], obs, t))
    out.set('Moon', bodyPosition(A.Body.Moon, obs, t))
    for (const o of db.deepSky) {
      const eq = targets.grid.precess(o.ra, o.dec)
      out.set(o.id, altAz(eq.ra, eq.dec, location.lat, lst))
    }
    return out
  }, [t, targets, obs, db.deepSky, location.lat, location.lon])

  const stars: DomeStar[] = useMemo(() => {
    if (!targets) return []
    const lst = lstHours(t, location.lon)
    return targets.grid.stars.map((s) => ({ name: s.name, mag: s.mag, ...altAz(s.ra, s.dec, location.lat, lst) }))
  }, [t, targets, location.lat, location.lon])

  const lines = useMemo(() => {
    const byName = new Map(stars.map((s) => [s.name, s]))
    const out: [DomeStar, DomeStar][] = []
    for (const segs of Object.values(ASTERISMS)) {
      for (const [a, b] of segs) {
        const sa = byName.get(a)
        const sb = byName.get(b)
        if (sa && sb && sa.alt > -2 && sb.alt > -2) out.push([sa, sb])
      }
    }
    return out
  }, [stars])

  const domeObjects: DomeObject[] = useMemo(() => {
    if (!targets) return []
    const ranking = targets.all.filter((x) => x.kind === 'dso' && x.score > 0).slice(0, 18).map((x) => x.id)
    const topDso = new Set(ranking)
    const out: DomeObject[] = []
    for (const e of entries) {
      const p = positions.get(e.id)
      if (!p || p.alt < 0) continue
      if (e.kind === 'dso' && !showAll && !topDso.has(e.id) && e.id !== selected) continue
      const mag = e.kind === 'planet' ? (ranked.get(e.id)?.mag ?? 3) : e.mag
      const rankIdx = ranking.indexOf(e.id)
      out.push({
        id: e.id,
        label: e.kind === 'dso' ? e.id : e.label.replace('The ', ''),
        alt: p.alt,
        az: p.az,
        kind: e.kind,
        mag,
        showLabel: e.kind !== 'dso' || (rankIdx >= 0 && rankIdx < 12),
        priority: e.kind === 'moon' ? 1 : e.kind === 'planet' ? 2 + (mag ?? 3) / 10 : 10 + (rankIdx < 0 ? 50 : rankIdx),
      })
    }
    for (const r of targets.all.filter((x) => x.kind === 'meteor')) {
      const sh = r.track.reduce((best, pt) => (Math.abs(pt.t - t) < Math.abs(best.t - t) ? pt : best), r.track[0])
      if (sh && sh.alt > 0) out.push({ id: r.id, label: `${r.name} radiant`, alt: sh.alt, az: sh.az, kind: 'radiant', mag: null, showLabel: true, priority: 4 })
    }
    return out
  }, [targets, entries, positions, showAll, selected, ranked, t])

  const sel = selected ? entries.find((e) => e.id === selected) ?? null : null
  const selRanked: RankedTarget | undefined = selected ? ranked.get(selected) : undefined
  const selPos = selected ? positions.get(selected) ?? domeObjects.find((o) => o.id === selected) : undefined

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries
      .filter((e) => (filter === 'planets' ? e.kind !== 'dso' : filter === 'messier' ? e.catalog === 'Messier' : filter === 'ngc' ? e.kind === 'dso' && e.catalog !== 'Messier' : filter === 'up' ? (positions.get(e.id)?.alt ?? -1) > 10 : true))
      .filter((e) => !q || e.label.toLowerCase().includes(q) || e.type.toLowerCase().includes(q) || e.id.toLowerCase() === q)
  }, [entries, filter, query, positions])

  if (!night || !targets) return <Card>Preparing sky map…</Card>
  const moon = moonState(t)
  const steps = 10 * 60000

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-muted">{fmtDate(keyNoon(night.key, tz), tz, 'long')}</p>
            <p className="tabular text-2xl font-bold leading-tight">{fmt(t)}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => setT(Math.min(end, Math.max(start, now)))} disabled={now < start || now > end}>
              <Clock size={14} /> Now
            </Button>
          </div>
        </div>
        <input type="range" className="h-10 w-full" min={start} max={end} step={steps} value={Math.min(end, Math.max(start, t))} onChange={(e) => setT(Number(e.target.value))} aria-label="Scrub through tonight's hours" />
        <div className="tabular -mt-1 flex justify-between text-[11px] text-muted">
          <span>Sunset {fmt(start)}</span>
          {night.bestWindow && (
            <span>
              Best {fmt(night.bestWindow.start)}–{fmt(night.bestWindow.end)}
            </span>
          )}
          <span>Sunrise {fmt(end)}</span>
        </div>
        <div className="mt-2">
          <SkyDome objects={domeObjects} stars={stars} lines={lines} facing={FACING_AZ[facing]} selectedId={selected} onSelect={(id) => setSelected(id === selected ? null : id)} />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className="text-xs text-muted">Facing</span>
          <Segmented<Facing> className="flex-1" value={facing} onChange={setFacing} options={(['N', 'E', 'S', 'W'] as Facing[]).map((f) => ({ value: f, label: f }))} />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <span>● planets</span>
            <span>○ deep-sky</span>
            <span>✳ meteor radiant</span>
            <span>Moon {Math.round(moon.illum * 100)}%</span>
          </span>
          <label className="flex min-h-9 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> all objects
          </label>
        </div>
      </Card>

      {sel && (
        <Card title={sel.label} action={<Button size="sm" variant="ghost" onClick={() => setSelected(null)}>Clear</Button>}>
          <SelectedDetails entry={sel} ranked={selRanked} alt={selPos?.alt} az={selPos?.az} t={t} />
          <Button className="mt-3 w-full" variant="solid" onClick={() => quickLog(sel.id)}>
            Log as spotted
          </Button>
        </Card>
      )}

      <Card title="Target explorer" icon={<Search size={18} className="text-accent" />}>
        <input className="mb-3 min-h-12 w-full px-3" placeholder="Search M31, Jupiter, nebula…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
          {(
            [
              ['all', 'All'],
              ['up', `Up at ${fmt(t)}`],
              ['planets', 'Planets & Moon'],
              ['messier', 'Messier'],
              ['ngc', 'NGC / showpieces'],
            ] as [ListFilter, string][]
          ).map(([f, l]) => (
            <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
              {l}
            </Chip>
          ))}
        </div>
        <ul className="flex flex-col divide-y divide-line">
          {filtered.map((e) => {
            const p = positions.get(e.id)
            const r = ranked.get(e.id)
            const isOpen = expanded === e.id
            return (
              <li key={e.id}>
                <button type="button" className="flex min-h-14 w-full items-center gap-3 py-2 text-left" onClick={() => setExpanded(isOpen ? null : e.id)} aria-expanded={isOpen}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{e.label}</span>
                    <span className="block text-xs text-muted">
                      {e.type}
                      {e.mag != null && e.kind === 'dso' ? ` · mag ${e.mag}` : ''}
                      {r && r.score > 0 ? ` · score ${r.score}` : ''}
                    </span>
                  </span>
                  <span className={cx('tabular text-right text-xs', p && p.alt > 10 ? 'text-ink' : 'text-faint')}>
                    {p ? (p.alt > 0 ? `${Math.round(p.alt)}° ${fmtDirection(p.az).split(' ')[0]}` : 'below') : '—'}
                  </span>
                  <ChevronDown size={16} className={cx('text-muted transition', isOpen && 'rotate-180')} />
                </button>
                {isOpen && (
                  <div className="pb-3">
                    <SelectedDetails entry={e} ranked={r} alt={p?.alt} az={p?.az} t={t} />
                    <Button size="sm" className="mt-2" onClick={() => setSelected(e.id)}>
                      Show on map
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}

function SelectedDetails({ entry, ranked, alt, az, t }: { entry: Entry; ranked?: RankedTarget; alt?: number; az?: number; t: number }) {
  const { location, selectedNight: night, tz, fmt, gear } = useApp()
  const rts: RiseTransitSet | null = useMemo(() => {
    if (!night) return null
    const noon = keyNoon(night.key, tz)
    const obs = makeObserver(location)
    if (entry.kind === 'planet') return bodyRiseTransitSet(BODY[entry.id as PlanetName], obs, noon)
    if (entry.kind === 'moon') return bodyRiseTransitSet(A.Body.Moon, obs, noon)
    if (entry.ra != null && entry.dec != null) return fixedRiseTransitSet(entry.ra, entry.dec, location.lat, location.lon, noon)
    return null
  }, [entry, night, tz, location])
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="tabular grid grid-cols-3 gap-2 text-center">
        <Mini label={`At ${fmt(t)}`} value={alt != null ? (alt > 0 ? `${Math.round(alt)}° up` : 'below horizon') : '—'} />
        <Mini label="Direction" value={az != null ? fmtDirection(az) : '—'} />
        <Mini label="Max altitude" value={rts ? `${Math.round(rts.transitAlt)}°` : '—'} />
        <Mini label="Rise" value={rts?.status === 'circumpolar' ? 'never sets' : rts?.status === 'never' ? 'never rises' : fmt(rts?.rise)} />
        <Mini label="Transit" value={fmt(rts?.transit)} />
        <Mini label="Set" value={rts?.status === 'normal' ? fmt(rts.set) : '—'} />
      </div>
      {ranked ? (
        <>
          <p className="leading-snug">
            <span className="font-semibold">{gear === 'naked' ? 'Naked eye' : gear === 'binoculars' ? 'Binoculars' : 'Telescope'}: </span>
            {ranked.looks[gear]}
          </p>
          <ol className="list-decimal space-y-1 pl-5 leading-snug text-muted">
            {ranked.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          {ranked.difficulty === 'Beyond reach' && <p className="text-xs text-warn">Beyond reach tonight with this gear/sky — try darker skies or more aperture.</p>}
        </>
      ) : (
        entry.hop && <p className="leading-snug text-muted">Star-hop: {entry.hop}</p>
      )}
      {!ranked && entry.kind === 'planet' && <p className="text-xs text-muted">Not well placed during darkness on this night.</p>}
    </div>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-2 px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-muted">{label}</div>
      <div className="text-sm font-semibold">{value}</div>
    </div>
  )
}
