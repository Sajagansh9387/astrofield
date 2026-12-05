import * as A from 'astronomy-engine'
import { ChevronDown, Clock, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { SkyDome, type DomeConstellation, type DomeObject, type DomePoint, type DomeStar } from '../components/SkyDome'
import { useAnimatedAngle } from '../lib/motion'
import { Button, Card, Chip, Segmented, cx } from '../components/ui'
import { CONSTELLATION_NAMES } from '../data/stars'
import { loadSky, type SkyData } from '../lib/sky'
import { BODY, PLANETS, altAz, bodyPosition, bodyRiseTransitSet, fixedRiseTransitSet, fmtDirection, lstHours, makeObserver, moonState, type PlanetName, type RiseTransitSet } from '../lib/astro'
import type { RankedTarget } from '../lib/targets'
import { fmtDate, keyNoon } from '../lib/time'
import { useApp } from '../state/AppContext'
import { useTargets } from '../state/useTargets'

type Facing = 'N' | 'E' | 'S' | 'W'
const FACING_AZ: Record<Facing, number> = { N: 0, E: 90, S: 180, W: 270 }
type ListFilter = 'all' | 'planets' | 'messier' | 'caldwell' | 'ngc' | 'up'
type TypeFilter = 'any' | 'galaxy' | 'cluster' | 'nebula' | 'planetary'
const PAGE = 40

const TYPE_FILTERS: [TypeFilter, string][] = [
  ['any', 'Any type'],
  ['galaxy', 'Galaxies'],
  ['cluster', 'Clusters'],
  ['nebula', 'Nebulae'],
  ['planetary', 'Planetaries'],
]

function typeGroup(type: string): TypeFilter {
  if (type.startsWith('Galaxy')) return 'galaxy'
  if (type === 'Planetary Nebula') return 'planetary'
  if (type.includes('Cluster') || type === 'Asterism' || type === 'Star Cloud' || type === 'Double Star') return 'cluster'
  if (type.includes('Nebula') || type === 'Supernova Remnant') return 'nebula'
  return 'any'
}

/** "M31" → 31, so the Messier list can be shown in catalogue order. */
const messierNo = (id: string) => Number(/^M(\d+)$/.exec(id)?.[1] ?? 999)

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
  caldwell?: number[]
  /** lower-case text the search box matches against */
  search: string
}

export function SkyMapTab() {
  const { selectedNight: night, location, tz, fmt, db, skyFocus, setSkyFocus, now, quickLog } = useApp()
  const targets = useTargets(night)
  const [facing, setFacing] = useState<Facing>(location.lat >= 0 ? 'S' : 'N')
  // Turning to face another direction rotates the dome smoothly instead of jumping.
  const facingAz = useAnimatedAngle(FACING_AZ[facing], 500)
  const [selected, setSelected] = useState<string | null>(skyFocus)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ListFilter>('all')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('any')
  const [limit, setLimit] = useState(PAGE)
  const [showAll, setShowAll] = useState(false)
  const [showFigures, setShowFigures] = useState(true)
  // Full star field + constellation figures, loaded in the background.
  const [sky, setSky] = useState<SkyData | null>(null)
  useEffect(() => {
    let alive = true
    void loadSky().then((d) => alive && setSky(d))
    return () => {
      alive = false
    }
  }, [])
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
      ...PLANETS.map((p) => ({ id: p, label: p, type: 'Planet', mag: null, kind: 'planet' as const, search: `${p} planet`.toLowerCase() })),
      { id: 'Moon', label: 'The Moon', type: 'Moon', mag: -12, kind: 'moon' as const, search: 'the moon' },
      ...db.deepSky.map((o) => {
        const label = o.name !== o.id ? `${o.id} · ${o.name}` : o.id
        const cald = o.caldwell?.map((n) => `c${n} caldwell ${n}`).join(' ') ?? ''
        return {
          id: o.id,
          label,
          type: o.type,
          mag: o.mag,
          kind: 'dso' as const,
          ra: o.ra,
          dec: o.dec,
          hop: o.hop,
          catalog: o.catalog,
          caldwell: o.caldwell,
          search: `${label} ${o.alias ?? ''} ${cald} ${o.type} ${o.con} ${CONSTELLATION_NAMES[o.con] ?? ''}`.toLowerCase(),
        }
      }),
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

  // Precess the star field and figures to tonight's equinox once per night; only alt/az changes as you scrub.
  const skyEq = useMemo(() => {
    if (!sky || !targets) return null
    const p = targets.grid.precess
    return {
      stars: sky.stars.map((s) => ({ ...p(s.ra, s.dec), mag: s.mag })),
      figures: sky.figures.map((f) => f.points.map((pt) => p(pt.ra, pt.dec))),
      labels: sky.labels.map((l) => ({ ...p(l.ra, l.dec), name: l.name, rank: l.rank })),
    }
  }, [sky, targets])
  const skyNow = useMemo(() => {
    if (!skyEq) return null
    const lst = lstHours(t, location.lon)
    const field = skyEq.stars.map((s) => ({ ...altAz(s.ra, s.dec, location.lat, lst), mag: s.mag }))
    const figures: DomePoint[][] = skyEq.figures.map((poly) => poly.map((pt) => altAz(pt.ra, pt.dec, location.lat, lst)))
    const constellations: DomeConstellation[] = skyEq.labels.map((l) => ({ ...altAz(l.ra, l.dec, location.lat, lst), name: l.name, rank: l.rank }))
    return { field, figures, constellations }
  }, [skyEq, t, location.lat, location.lon])

  const domeObjects: DomeObject[] = useMemo(() => {
    if (!targets) return []
    const ranking = targets.all.filter((x) => x.kind === 'dso' && x.score > 0).slice(0, 18).map((x) => x.id)
    const topDso = new Set(ranking)
    // "Everything in reach": every object your gear can show tonight (not all ~900 catalogue entries).
    const inReach = (id: string) => (ranked.get(id)?.score ?? 0) > 0
    const out: DomeObject[] = []
    for (const e of entries) {
      const p = positions.get(e.id)
      if (!p || p.alt < 0) continue
      if (e.kind === 'dso' && !topDso.has(e.id) && e.id !== selected && !(showAll && inReach(e.id))) continue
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
    const qId = q.replace(/\s+/g, '')
    // "C41" / "Caldwell 41" look up a Caldwell number rather than matching "NGC4103" by substring.
    const cm = /^(?:c|caldwell)\s*(\d{1,3})$/.exec(q)
    const caldwellQ = cm ? Number(cm[1]) : null
    const list = entries
      .filter((e) =>
        filter === 'planets'
          ? e.kind !== 'dso'
          : filter === 'messier'
            ? e.catalog === 'Messier'
            : filter === 'caldwell'
              ? !!e.caldwell?.length
              : filter === 'ngc'
                ? e.kind === 'dso' && e.catalog !== 'Messier'
                : filter === 'up'
                  ? (positions.get(e.id)?.alt ?? -1) > 10
                  : true,
      )
      .filter((e) => typeFilter === 'any' || (e.kind === 'dso' && typeGroup(e.type) === typeFilter))
      .filter((e) => !q || (caldwellQ != null ? e.caldwell?.includes(caldwellQ) || e.id.toLowerCase() === qId : e.search.includes(q) || e.id.toLowerCase() === qId))
    // Planets & Moon first, then what's best tonight; catalogue order for the Messier / Caldwell lists.
    const score = (e: Entry) => ranked.get(e.id)?.score ?? 0
    const order = (e: Entry) =>
      filter === 'messier' ? messierNo(e.id) : filter === 'caldwell' ? (e.caldwell?.[0] ?? 999) : e.kind === 'dso' ? 1000 - score(e) : e.kind === 'moon' ? 0 : 1
    return list
      .map((e, i) => ({ e, i, exact: q !== '' && e.id.toLowerCase() === qId }))
      .sort((a, b) => Number(b.exact) - Number(a.exact) || order(a.e) - order(b.e) || (a.e.mag ?? 99) - (b.e.mag ?? 99) || a.i - b.i)
      .map((x) => x.e)
  }, [entries, filter, typeFilter, query, positions, ranked])

  // Start from the first page again whenever the list changes.
  useEffect(() => setLimit(PAGE), [filter, typeFilter, query])

  if (!night || !targets) return <Card>Preparing sky map…</Card>
  const moon = moonState(t)
  const steps = 10 * 60000

  return (
    <div className="flex flex-col gap-4 land:grid land:grid-cols-[minmax(0,1.15fr)_minmax(360px,1fr)] land:items-start land:gap-5">
      <div className="stagger contents land:sticky land:top-5 land:flex land:flex-col land:gap-4">
      <Card hud className="p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="label">{fmtDate(keyNoon(night.key, tz), tz, 'long')} · sky at</p>
            <p className="mono text-[26px] font-bold leading-tight">{fmt(t)}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => setT(Math.min(end, Math.max(start, now)))} disabled={now < start || now > end}>
              <Clock size={14} /> Now
            </Button>
          </div>
        </div>
        <input type="range" className="h-10 w-full" min={start} max={end} step={steps} value={Math.min(end, Math.max(start, t))} onChange={(e) => setT(Number(e.target.value))} aria-label="Scrub through tonight's hours" />
        <div className="mono -mt-1 flex justify-between text-[10.5px] text-muted">
          <span>Sunset {fmt(start)}</span>
          {night.bestWindow && (
            <span>
              Best {fmt(night.bestWindow.start)}–{fmt(night.bestWindow.end)}
            </span>
          )}
          <span>Sunrise {fmt(end)}</span>
        </div>
        <div className="mt-2 [&>svg]:land:max-w-[min(100%,max(300px,calc(100dvh_-_335px)))]">
          <SkyDome
            objects={domeObjects}
            stars={stars}
            field={skyNow?.field}
            figures={showFigures ? skyNow?.figures : undefined}
            constellations={showFigures ? skyNow?.constellations : undefined}
            facing={facingAz} selectedId={selected} onSelect={(id) => setSelected(id === selected ? null : id)} />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className="label">Facing</span>
          <Segmented<Facing> className="flex-1" value={facing} onChange={setFacing} options={(['N', 'E', 'S', 'W'] as Facing[]).map((f) => ({ value: f, label: f }))} />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <span>● planets</span>
            <span>○ deep-sky</span>
            <span>✳ meteor radiant</span>
            <span>Moon {Math.round(moon.illum * 100)}%</span>
          </span>
          <span className="flex flex-wrap gap-x-4">
            <label className="flex min-h-9 items-center gap-2">
              <input type="checkbox" className="h-5 w-5" checked={showFigures} onChange={(e) => setShowFigures(e.target.checked)} /> constellations
            </label>
            <label className="flex min-h-9 items-center gap-2">
              <input type="checkbox" className="h-5 w-5" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> everything in reach
            </label>
          </span>
        </div>
      </Card>
      </div>

      <div className="stagger contents land:flex land:flex-col land:gap-4">
      {sel && (
        <Card title={sel.label} action={<Button size="sm" variant="ghost" onClick={() => setSelected(null)}>Clear</Button>}>
          <SelectedDetails entry={sel} ranked={selRanked} alt={selPos?.alt} az={selPos?.az} t={t} />
          <Button className="mt-3 w-full" variant="solid" onClick={() => quickLog(sel.id)}>
            Log as spotted
          </Button>
        </Card>
      )}

      <Card title="Target explorer" icon={<Search size={18} className="text-accent" />}>
        <input className="mb-3 min-h-12 w-full px-3" type="search" placeholder="Search M31, C41, Cygnus, nebula…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 land:mx-0 land:flex-wrap land:px-0">
          {(
            [
              ['all', 'All'],
              ['up', `Up at ${fmt(t)}`],
              ['planets', 'Planets & Moon'],
              ['messier', 'Messier'],
              ['caldwell', 'Caldwell'],
              ['ngc', 'NGC / IC & more'],
            ] as [ListFilter, string][]
          ).map(([f, l]) => (
            <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
              {l}
            </Chip>
          ))}
        </div>
        {filter !== 'planets' && (
          <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 land:mx-0 land:flex-wrap land:px-0">
            {TYPE_FILTERS.map(([f, l]) => (
              <Chip key={f} active={typeFilter === f} onClick={() => setTypeFilter(f)}>
                {l}
              </Chip>
            ))}
          </div>
        )}
        <p className="mono mb-1 text-[11px] text-muted" aria-live="polite">
          {filtered.length === 0 ? 'Nothing matches.' : `${Math.min(limit, filtered.length)} of ${filtered.length} · ${filter === 'messier' ? 'catalogue order' : filter === 'caldwell' ? 'Caldwell order' : 'best tonight first'}`}
        </p>
        <ul key={`${filter}|${typeFilter}`} className="stagger stagger-fast flex flex-col divide-y divide-line">
          {filtered.slice(0, limit).map((e) => {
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
                      {e.caldwell && !/^C\d/.test(e.id) ? ` · C${e.caldwell.join(' & C')}` : ''}
                      {e.mag != null && e.kind === 'dso' ? ` · mag ${e.mag}` : ''}
                      {r && r.score > 0 ? ` · score ${r.score}` : ''}
                    </span>
                  </span>
                  <span className={cx('mono text-right text-[11px]', p && p.alt > 10 ? 'text-ink' : 'text-faint')}>
                    {p ? (p.alt > 0 ? `${Math.round(p.alt)}° ${fmtDirection(p.az).split(' ')[0]}` : 'below') : '—'}
                  </span>
                  <ChevronDown size={16} className={cx('shrink-0 text-muted transition-transform duration-300', isOpen && 'rotate-180')} />
                </button>
                {isOpen && (
                  <div className="anim-fade-up pb-3">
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
        {filtered.length > limit && (
          <Button className="mt-3 w-full" onClick={() => setLimit((n) => n + PAGE * 2)}>
            Show more ({filtered.length - limit} left)
          </Button>
        )}
      </Card>
      </div>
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
      <div className="mono grid grid-cols-3 gap-2 text-center">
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
