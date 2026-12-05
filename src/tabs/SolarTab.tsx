import * as A from 'astronomy-engine'
import { Clock3, Moon, Orbit, Pause, Play, RotateCcw, Sun, Telescope } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { julianDate, useClock } from '../components/MissionClock'
import { MoonIcon } from '../components/MoonIcon'
import { Button, Card, Segmented, StatusLight, cx } from '../components/ui'
import { BODY, PLANETS, R2D, type PlanetName, bodyPosition, bodyRiseTransitSet, fmtDirection, lstHours, makeObserver, moonPhaseName, nightTimes, planetDisk, toTime } from '../lib/astro'
import { fmtDate, fmtDuration, keyNoon, zonedParts, zonedToUtc } from '../lib/time'
import { useApp } from '../state/AppContext'

const DAY = 86400000
const AU_KM = 149597870.7
const LIGHT_MIN_PER_AU = 499.004784 / 60
const minus = (n: number, digits = 1) => (n < 0 ? `−${Math.abs(n).toFixed(digits)}` : n.toFixed(digits))
const signed = (n: number, digits = 0) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`

// =====================================================================================
// Orrery
// =====================================================================================

type OrbName = PlanetName | 'Earth'
const ORBITS: { name: OrbName; body: A.Body; period: number }[] = [
  { name: 'Mercury', body: A.Body.Mercury, period: 87.969 },
  { name: 'Venus', body: A.Body.Venus, period: 224.701 },
  { name: 'Earth', body: A.Body.Earth, period: 365.256 },
  { name: 'Mars', body: A.Body.Mars, period: 686.98 },
  { name: 'Jupiter', body: A.Body.Jupiter, period: 4332.59 },
  { name: 'Saturn', body: A.Body.Saturn, period: 10759.22 },
  { name: 'Uranus', body: A.Body.Uranus, period: 30688.5 },
  { name: 'Neptune', body: A.Body.Neptune, period: 60182 },
]
const ECL = A.Rotation_EQJ_ECL()
/** Heliocentric position in the J2000 ecliptic plane (AU). */
function helio(body: A.Body, t: number): { x: number; y: number; r: number; lon: number } {
  const v = A.RotateVector(ECL, A.HelioVector(body, toTime(t)))
  return { x: v.x, y: v.y, r: Math.hypot(v.x, v.y), lon: (Math.atan2(v.y, v.x) * R2D + 360) % 360 }
}
type Mode = 'inner' | 'full'
const INNER_MAX = 1.72
const R = 100
const scale = (r: number, mode: Mode) => (mode === 'inner' ? (r / INNER_MAX) * R : Math.sqrt(r / 31) * R)
const project = (p: { x: number; y: number; r: number }, mode: Mode) => {
  const s = scale(p.r, mode) / (p.r || 1)
  return { X: p.x * s, Y: -p.y * s }
}

const START = Date.now()
const MIN_OFF = -365
const MAX_OFF = Math.ceil((Date.UTC(2037, 0, 1) - START) / DAY)
const SPEEDS = [1, 7, 30, 120] as const

function Orrery({ selected, onSelect }: { selected: PlanetName; onSelect: (p: PlanetName) => void }) {
  const { tz } = useApp()
  const [mode, setMode] = useState<Mode>('inner')
  const [offset, setOffset] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(30)
  const t = START + offset * DAY

  // One orbit's worth of positions per planet, sampled once.
  const paths = useMemo(
    () =>
      ORBITS.map((o) => ({
        name: o.name,
        pts: Array.from({ length: 120 }, (_, i) => helio(o.body, START + (i / 120) * o.period * DAY)),
      })),
    [],
  )
  const pos = useMemo(() => ORBITS.map((o) => ({ ...o, p: helio(o.body, t) })), [t])

  // Playback: advance `speed` days per second until the end of the range.
  const last = useRef(0)
  useEffect(() => {
    if (!playing) return
    let raf = 0
    last.current = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last.current) / 1000)
      last.current = now
      setOffset((o) => {
        const next = o + dt * speed
        if (next >= MAX_OFF) {
          setPlaying(false)
          return MAX_OFF
        }
        return next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed])

  const earth = pos.find((b) => b.name === 'Earth')!.p
  const sel = pos.find((b) => b.name === selected)!.p
  const elong = A.Elongation(BODY[selected], toTime(t))
  const disk = planetDisk(selected, t)
  const distEarth = disk.distAu
  const distSun = A.HelioDistance(BODY[selected], toTime(t))
  const pathD = (pts: { x: number; y: number; r: number }[]) => pts.map((p, i) => { const q = project(p, mode); return `${i ? 'L' : 'M'}${q.X.toFixed(2)} ${q.Y.toFixed(2)}` }).join(' ') + 'Z'
  const shownInMode = (name: OrbName) => mode === 'full' || ['Mercury', 'Venus', 'Earth', 'Mars'].includes(name)
  const days = Math.round(offset)

  return (
    <Card
      hud
      className="order-1"
      title="Orrery"
      icon={<Orbit />}
      action={<Segmented<Mode> className="w-40" value={mode} onChange={setMode} options={[{ value: 'inner', label: 'Inner' }, { value: 'full', label: 'Full' }]} />}
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="label">Epoch</p>
          <p className="mono text-[22px] font-semibold leading-tight">{new Date(t).toISOString().slice(0, 10)}</p>
        </div>
        <div className="text-right">
          <p className="label !text-accent">{selected}</p>
          <p className={cx('mono text-[13px] font-semibold', days === 0 ? 'text-prime' : 'text-accent')}>{days === 0 ? 'NOW' : `T${days > 0 ? '+' : '−'}${Math.abs(days)}d`}</p>
        </div>
      </div>
      <div className="mx-auto mt-2 aspect-square w-full max-w-[560px] land:max-w-[min(100%,max(300px,calc(100dvh-330px)))]">
        <svg viewBox="-118 -118 236 236" className="h-full w-full touch-none select-none" role="img" aria-label={`Orrery for ${new Date(t).toISOString().slice(0, 10)}: positions of the planets around the Sun`}>
          <defs>
            <radialGradient id="sun-glow">
              <stop offset="0%" stopColor="var(--c-sun)" stopOpacity="0.9" />
              <stop offset="35%" stopColor="var(--c-sun)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--c-sun)" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Ecliptic longitude ring, 0° = vernal equinox direction */}
          <circle r={106} fill="none" stroke="var(--c-grid)" strokeWidth={0.4} />
          {Array.from({ length: 36 }, (_, i) => {
            const a = (i * 10 * Math.PI) / 180
            const long = i % 3 === 0
            return <line key={i} x1={Math.cos(a) * 106} y1={-Math.sin(a) * 106} x2={Math.cos(a) * (long ? 101 : 103.5)} y2={-Math.sin(a) * (long ? 101 : 103.5)} stroke="var(--c-grid)" strokeWidth={long ? 0.7 : 0.4} />
          })}
          {[0, 90, 180, 270].map((d) => {
            const a = (d * Math.PI) / 180
            return (
              <text key={d} x={Math.cos(a) * 112.5} y={-Math.sin(a) * 112.5 + 1.8} textAnchor="middle" fontSize={4.6} fill="var(--c-faint)" fontFamily="var(--font-mono)">
                {d === 0 ? 'γ' : `${d}°`}
              </text>
            )
          })}
          {/* Orbits */}
          {paths.filter((o) => shownInMode(o.name)).map((o) => (
            <path key={o.name} d={pathD(o.pts)} fill="none" stroke={o.name === selected ? 'var(--c-accent)' : o.name === 'Earth' ? 'color-mix(in srgb, var(--c-accent) 45%, var(--c-grid))' : 'var(--c-grid)'} strokeWidth={o.name === selected ? 0.9 : 0.6} strokeOpacity={o.name === selected ? 0.8 : 1} />
          ))}
          {/* Sun */}
          <circle r={14} fill="url(#sun-glow)" />
          <circle r={3.6} fill="var(--c-sun)" />
          {/* Earth → selected planet line of sight */}
          {shownInMode(selected) && (() => {
            const a = project(earth, mode)
            const b = project(sel, mode)
            return <line x1={a.X} y1={a.Y} x2={b.X} y2={b.Y} stroke="var(--c-accent)" strokeWidth={0.6} strokeDasharray="2 1.6" opacity={0.85} />
          })()}
          {/* Bodies */}
          {pos.map((b) => {
            const isEarth = b.name === 'Earth'
            const isSel = b.name === selected
            if (!shownInMode(b.name)) {
              // Outer planets in the inner view: a direction marker on the rim.
              const ang = Math.atan2(b.p.y, b.p.x)
              const x = Math.cos(ang) * 106
              const y = -Math.sin(ang) * 106
              return (
                <g key={b.name} onClick={() => onSelect(b.name as PlanetName)} className="cursor-pointer">
                  <circle cx={x} cy={y} r={7} fill="transparent" />
                  <circle cx={x} cy={y} r={isSel ? 2.4 : 1.8} fill={isSel ? 'var(--c-accent)' : 'var(--c-planet)'} />
                  <text x={Math.cos(ang) * 92} y={-Math.sin(ang) * 92 + 1.6} textAnchor="middle" fontSize={4.6} fill={isSel ? 'var(--c-accent)' : 'var(--c-muted)'} fontFamily="var(--font-mono)">
                    {b.name.slice(0, 3).toUpperCase()}
                  </text>
                </g>
              )
            }
            const q = project(b.p, mode)
            const r = isEarth ? 3 : b.name === 'Jupiter' || b.name === 'Saturn' ? 3.6 : 2.6
            return (
              <g key={b.name} onClick={isEarth ? undefined : () => onSelect(b.name as PlanetName)} className={isEarth ? undefined : 'cursor-pointer'}>
                <circle cx={q.X} cy={q.Y} r={10} fill="transparent" />
                {isSel && <circle cx={q.X} cy={q.Y} r={r + 2.6} fill="none" stroke="var(--c-accent)" strokeWidth={0.7} className="status-light" />}
                {b.name === 'Saturn' && <ellipse cx={q.X} cy={q.Y} rx={r + 2.2} ry={1.3} fill="none" stroke="var(--c-planet)" strokeWidth={0.6} />}
                <circle cx={q.X} cy={q.Y} r={r} fill={isEarth ? 'var(--c-accent)' : 'var(--c-planet)'} stroke="var(--c-bg)" strokeWidth={0.8} />
                <text x={q.X} y={q.Y - r - 2.4} textAnchor="middle" fontSize={5.2} fontWeight={600} fill={isSel ? 'var(--c-accent)' : isEarth ? 'var(--c-text)' : 'var(--c-muted)'} fontFamily="var(--font-mono)" stroke="var(--c-surface)" strokeWidth={1.6} paintOrder="stroke">
                  {b.name.toUpperCase()}
                </text>
              </g>
            )
          })}
        </svg>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Readout label="Sun dist" value={`${distSun.toFixed(2)} AU`} />
        <Readout label="Earth dist" value={`${distEarth.toFixed(2)} AU`} sub={`${(distEarth * LIGHT_MIN_PER_AU).toFixed(1)} light-min`} />
        <Readout label="Elongation" value={`${elong.elongation.toFixed(0)}° ${elong.visibility === 'evening' ? 'E' : 'W'}`} sub={`${elong.visibility} sky`} />
        <Readout label="Magnitude" value={minus(disk.mag)} sub={`${disk.diameter.toFixed(1)}″ disk`} />
      </div>

      <div className="mt-4">
        <input type="range" min={MIN_OFF} max={MAX_OFF} step={1} value={days} onChange={(e) => { setPlaying(false); setOffset(Number(e.target.value)) }} className="w-full accent-[var(--c-accent)]" aria-label="Orrery date" aria-valuetext={new Date(t).toISOString().slice(0, 10)} />
        <div className="mono mt-0.5 flex justify-between text-[10px] text-faint">
          <span>{new Date(START + MIN_OFF * DAY).getUTCFullYear()}</span>
          <span>today</span>
          <span>2036</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" variant={playing ? 'solid' : 'soft'} onClick={() => { if (offset >= MAX_OFF) setOffset(0); setPlaying(!playing) }} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? 'Pause' : 'Play'}
          </Button>
          <Button size="sm" onClick={() => { setPlaying(false); setOffset(0) }}>
            <RotateCcw size={14} /> Now
          </Button>
          <div className="ml-auto flex gap-1" role="group" aria-label="Playback speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" onClick={() => setSpeed(s)} aria-pressed={speed === s} className={cx('mono min-h-9 rounded-lg border px-2 text-[11px] font-semibold', speed === s ? 'tint-accent border-accent/60 text-accent' : 'border-line text-muted')}>
                {s}d/s
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-faint">{mode === 'inner' ? 'Distances to scale out to Mars; outer planets are marked on the rim in their direction.' : 'Square-root distance scale so the whole system fits.'} Tap a planet to select it.</p>
      </div>
      <span className="sr-only" aria-live="polite">{fmtDate(t, tz, 'year')}</span>
    </Card>
  )
}

function Readout({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cx('min-w-0 rounded-[10px] border border-line bg-surface-2/70 px-2.5 py-2', className)}>
      <p className="label truncate !text-[9.5px]">{label}</p>
      <p className="mono mt-0.5 truncate text-[15px] font-semibold leading-tight">{value}</p>
      {sub && <p className="truncate text-[11px] text-muted">{sub}</p>}
    </div>
  )
}

// =====================================================================================
// Planet ephemeris
// =====================================================================================

interface PlanetRow {
  name: PlanetName
  mag: number
  diameter: number
  phase: number
  dist: number
  helio: number
  con: string
  elong: number
  side: 'E' | 'W'
  alt: number
  az: number
  rise: number | null
  transit: number | null
  set: number | null
  status: { tone: 'prime' | 'good' | 'fair' | 'poor' | 'accent'; text: string; detail: string }
}

function usePlanetRows(at: number): PlanetRow[] {
  const { location, tz, selectedKey, selectedNight, fmt } = useApp()
  return useMemo(() => {
    const obs = makeObserver(location)
    const noon = keyNoon(selectedKey, tz)
    const from = selectedNight?.sunset ?? noon + 6 * 3600000
    const to = selectedNight?.sunrise ?? noon + 18 * 3600000
    // Moments of the selected night when the Sun is at least 6° down.
    const dark: number[] = []
    for (let x = from; x <= to; x += 15 * 60000) if (bodyPosition(A.Body.Sun, obs, x, false).alt <= -6) dark.push(x)
    return PLANETS.map((name) => {
      const body = BODY[name]
      const time = toTime(at)
      const ill = A.Illumination(body, time)
      const disk = planetDisk(name, at)
      const eqj = A.Equator(body, time, obs, false, true)
      const el = A.Elongation(body, time)
      const now = bodyPosition(body, obs, at)
      const rts = bodyRiseTransitSet(body, obs, noon)
      // Highest point while the Sun is at least 6° down during the selected night.
      let best = { alt: -90, t: 0 }
      for (const x of dark) {
        const p = bodyPosition(body, obs, x)
        if (p.alt > best.alt) best = { alt: p.alt, t: x }
      }
      const faint = disk.mag > 5.5
      let status: PlanetRow['status']
      if (el.elongation < 12) status = { tone: 'poor', text: 'No-go', detail: 'Lost in the Sun’s glare' }
      else if (best.alt >= 25) status = { tone: faint ? 'accent' : 'prime', text: 'Go', detail: `Best ${fmt(best.t)} · ${Math.round(best.alt)}° up${faint ? ' · binoculars' : ''}` }
      else if (best.alt >= 10) status = { tone: faint ? 'accent' : 'good', text: 'Go', detail: `Best ${fmt(best.t)} · ${Math.round(best.alt)}° up${faint ? ' · binoculars' : ''}` }
      else if (best.alt > 0) status = { tone: 'fair', text: 'Low', detail: `Peaks ${Math.round(best.alt)}° up at ${fmt(best.t)}` }
      else status = { tone: 'poor', text: 'No-go', detail: 'Below the horizon after dark' }
      return {
        name,
        mag: disk.mag,
        diameter: disk.diameter,
        phase: disk.phase,
        dist: ill.geo_dist,
        helio: ill.helio_dist,
        con: A.Constellation(eqj.ra, eqj.dec).name,
        elong: el.elongation,
        side: el.visibility === 'evening' ? 'E' : 'W',
        alt: now.alt,
        az: now.az,
        rise: rts.rise,
        transit: rts.transit,
        set: rts.set,
        status,
      }
    })
  }, [at, location, tz, selectedKey, selectedNight, fmt])
}

function PlanetTable({ rows, selected, onSelect }: { rows: PlanetRow[]; selected: PlanetName; onSelect: (p: PlanetName) => void }) {
  const { fmt } = useApp()
  return (
    <Card className="order-2" title="Planet ephemeris · selected night" icon={<Telescope />}>
      {/* Wide screens: a full table. */}
      <div className="-mx-4 hidden overflow-x-auto px-4 sm:block">
        <table className="w-full min-w-[540px] border-separate border-spacing-0 text-left text-[12.5px]">
          <thead>
            <tr className="[&>th]:label [&>th]:border-b [&>th]:border-line [&>th]:pb-2 [&>th]:pr-3 [&>th]:font-medium">
              <th>Planet</th>
              <th>Status</th>
              <th className="text-right">Mag</th>
              <th className="text-right">Size</th>
              <th className="text-right">Dist</th>
              <th className="text-right">Elong</th>
              <th className="max-[1399px]:hidden">Const</th>
              <th className="text-right">Rise</th>
              <th className="text-right">Transit</th>
              <th className="text-right">Set</th>
              <th className="text-right max-[1399px]:hidden">Alt now</th>
            </tr>
          </thead>
          <tbody className="mono">
            {rows.map((r) => (
              <tr key={r.name} onClick={() => onSelect(r.name)} aria-selected={r.name === selected} className={cx('cursor-pointer transition-colors [&>td]:border-b [&>td]:border-line/60 [&>td]:py-2 [&>td]:pr-3 hover:bg-surface-2', r.name === selected && 'tint-accent')}>
                <td className="font-sans text-[13.5px] font-semibold">
                  <span className={cx('mr-1.5 inline-block h-2 w-0.5 rounded-full align-middle', r.name === selected ? 'bg-accent' : 'bg-transparent')} aria-hidden />
                  {r.name}
                </td>
                <td title={r.status.detail}>
                  <StatusLight tone={r.status.tone}>{r.status.text}</StatusLight>
                </td>
                <td className="text-right">{minus(r.mag)}</td>
                <td className="text-right">{r.diameter.toFixed(1)}″</td>
                <td className="text-right">{r.dist.toFixed(2)} AU</td>
                <td className="text-right">
                  {r.elong.toFixed(0)}° {r.side}
                </td>
                <td className="max-w-[110px] truncate font-sans text-muted max-[1399px]:hidden">{r.con}</td>
                <td className="text-right">{fmt(r.rise)}</td>
                <td className="text-right">{fmt(r.transit)}</td>
                <td className="text-right">{fmt(r.set)}</td>
                <td className={cx('text-right max-[1399px]:hidden', r.alt > 0 ? 'text-ink' : 'text-faint')}>{signed(r.alt)}°</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Phones: compact cards. */}
      <ul className="flex flex-col gap-2 sm:hidden">
        {rows.map((r) => (
          <li key={r.name}>
            <button type="button" onClick={() => onSelect(r.name)} className={cx('w-full rounded-[10px] border p-2.5 text-left transition-colors', r.name === selected ? 'tint-accent border-accent/60' : 'border-line bg-surface-2/60')}>
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{r.name}</span>
                <StatusLight tone={r.status.tone}>{r.status.text}</StatusLight>
              </span>
              <span className="mt-0.5 block text-xs text-muted">{r.status.detail}</span>
              <span className="mono mt-1.5 grid grid-cols-4 gap-1 text-[11.5px]">
                <MiniStat k="Mag" v={minus(r.mag)} />
                <MiniStat k="Size" v={`${r.diameter.toFixed(1)}″`} />
                <MiniStat k="Dist" v={`${r.dist.toFixed(2)}AU`} />
                <MiniStat k="Elong" v={`${r.elong.toFixed(0)}°${r.side}`} />
                <MiniStat k="Rise" v={fmt(r.rise)} />
                <MiniStat k="Transit" v={fmt(r.transit)} />
                <MiniStat k="Set" v={fmt(r.set)} />
                <MiniStat k="Alt" v={`${signed(r.alt)}°`} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <PlanetDetail row={rows.find((r) => r.name === selected) ?? rows[0]} />
    </Card>
  )
}

function MiniStat({ k, v }: { k: string; v: string }) {
  return (
    <span className="min-w-0">
      <span className="block font-mono text-[9px] uppercase tracking-wider text-faint">{k}</span>
      <span className="block truncate">{v}</span>
    </span>
  )
}

const FACTS: Record<PlanetName, string> = {
  Mercury: 'Never strays more than 28° from the Sun: catch it low in twilight near a greatest elongation.',
  Venus: 'Shows phases like the Moon in any small telescope — a crescent when closest to Earth.',
  Mars: 'Surface detail (polar caps, Syrtis Major) needs a disk above ~10″ and steady seeing.',
  Jupiter: 'The four Galilean moons are visible in binoculars; their positions change night to night.',
  Saturn: 'The rings tilt toward us over a 15-year cycle; they appeared edge-on in 2025 and are opening again.',
  Uranus: 'A tiny blue-green disk in a telescope; at mag 5.7 it is just visible to the eye from a dark site.',
  Neptune: 'Needs binoculars and a finder chart; a telescope shows a minute blue disk and, with effort, Triton.',
}

function PlanetDetail({ row }: { row: PlanetRow }) {
  const { fmt } = useApp()
  return (
    <div key={row.name} className="anim-fade-up mt-3 rounded-xl border border-line bg-surface-2/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">
          {row.name} <span className="text-sm font-normal text-muted">in {row.con}</span>
        </p>
        <StatusLight tone={row.status.tone} blink>
          {row.status.text} · {row.status.detail}
        </StatusLight>
      </div>
      <div className="mono mt-2 grid grid-cols-3 gap-2 text-[12px] sm:grid-cols-6">
        <MiniStat k="Illuminated" v={`${Math.round(row.phase * 100)}%`} />
        <MiniStat k="From Sun" v={`${row.helio.toFixed(2)} AU`} />
        <MiniStat k="Light time" v={`${(row.dist * LIGHT_MIN_PER_AU).toFixed(1)} min`} />
        <MiniStat k="Distance" v={`${((row.dist * AU_KM) / 1e6).toFixed(0)} M km`} />
        <MiniStat k="Now" v={`${signed(row.alt)}° ${fmtDirection(row.az).split(' ')[0]}`} />
        <MiniStat k="Transit" v={fmt(row.transit)} />
      </div>
      <p className="mt-2 text-xs leading-snug text-muted">{FACTS[row.name]}</p>
    </div>
  )
}

// =====================================================================================
// Moon
// =====================================================================================

function MoonPanel({ at }: { at: number }) {
  const { location, tz, selectedKey, fmt } = useApp()
  const d = useMemo(() => {
    const time = toTime(at)
    const phase = A.MoonPhase(time)
    const ill = A.Illumination(A.Body.Moon, time)
    const distKm = A.GeoMoon(time).Length() * AU_KM
    // The most recent new Moon (there can be two in the last 31 days).
    let nm = A.SearchMoonPhase(0, toTime(at - 31 * DAY), 31)
    while (nm) {
      const next = A.SearchMoonPhase(0, toTime(nm.date.getTime() + DAY), 31)
      if (!next || next.date.getTime() > at) break
      nm = next
    }
    const age = nm ? (at - nm.date.getTime()) / DAY : 0
    const quarters: { name: string; t: number }[] = []
    let q = A.SearchMoonQuarter(time)
    for (let i = 0; i < 4; i++) {
      quarters.push({ name: ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'][q.quarter], t: q.time.date.getTime() })
      q = A.NextMoonQuarter(q)
    }
    const lib = A.Libration(time)
    const aps = A.SearchLunarApsis(time)
    const obs = makeObserver(location)
    const rts = bodyRiseTransitSet(A.Body.Moon, obs, keyNoon(selectedKey, tz))
    const pos = bodyPosition(A.Body.Moon, obs, at)
    const eqj = A.Equator(A.Body.Moon, time, obs, false, true)
    return { phase, illum: ill.phase_fraction, distKm, diam: (2 * Math.asin(1737.4 / distKm) * R2D * 60), age, quarters, lib, aps, rts, pos, con: A.Constellation(eqj.ra, eqj.dec).name }
  }, [at, location, tz, selectedKey])
  return (
    <Card className="order-3" title="Moon" icon={<Moon />}>
      <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          <MoonIcon phaseDeg={d.phase} size={104} mirror={location.lat < 0} />
          <span className="absolute inset-0 rounded-full shadow-[0_0_40px_-6px_var(--c-moon)] opacity-40" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-tight">{moonPhaseName(d.phase)}</p>
          <p className="mono mt-0.5 text-[28px] font-bold leading-none">{Math.round(d.illum * 100)}%</p>
          <p className="mono mt-1 text-[11px] text-muted">
            Age {d.age.toFixed(1)} d · in {d.con}
          </p>
          <p className="mono text-[11px] text-muted">
            ↑{fmt(d.rts.rise)} ↓{fmt(d.rts.set)} · now {signed(d.pos.alt)}°
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Readout label="Distance" value={`${Math.round(d.distKm).toLocaleString()} km`} sub={d.distKm < 365000 ? 'near perigee' : d.distKm > 400000 ? 'near apogee' : 'mid-orbit'} />
        <Readout label="Apparent size" value={`${d.diam.toFixed(1)}′`} sub={`libr. ${signed(d.lib.elon, 1)}° / ${signed(d.lib.elat, 1)}°`} />
      </div>
      <ul className="mt-3 grid grid-cols-4 gap-1.5 text-center">
        {d.quarters.map((q) => (
          <li key={q.t} className="flex flex-col items-center gap-1 rounded-[10px] border border-line bg-surface-2/60 px-1 py-2">
            <MoonIcon phaseDeg={{ 'New Moon': 0, 'First Quarter': 90, 'Full Moon': 180, 'Last Quarter': 270 }[q.name] ?? 0} size={18} mirror={location.lat < 0} />
            <span className="label !text-[8.5px] !tracking-[0.08em]">{q.name.replace('Quarter', 'Qtr')}</span>
            <span className="mono text-[11.5px] font-semibold">{fmtDate(q.t, tz)}</span>
          </li>
        ))}
      </ul>
      <p className="mono mt-2 text-[11px] text-muted">
        Next {d.aps.kind === A.ApsisKind.Pericenter ? 'perigee' : 'apogee'}: {fmtDate(d.aps.time.date.getTime(), tz, 'year')} · {Math.round(d.aps.dist_km).toLocaleString()} km
      </p>
    </Card>
  )
}

// =====================================================================================
// Sun
// =====================================================================================

const BANDS: { key: string; label: string; min: number; color: string }[] = [
  { key: 'day', label: 'Day', min: 0, color: 'color-mix(in srgb, var(--c-sun) 70%, var(--c-surface))' },
  { key: 'civil', label: 'Civil', min: -6, color: 'color-mix(in srgb, var(--c-accent) 60%, var(--c-surface))' },
  { key: 'nautical', label: 'Nautical', min: -12, color: 'color-mix(in srgb, var(--c-accent) 32%, var(--c-surface))' },
  { key: 'astro', label: 'Astro', min: -18, color: 'color-mix(in srgb, var(--c-accent) 14%, var(--c-surface))' },
  { key: 'night', label: 'Night', min: -91, color: 'var(--c-bg)' },
]
const bandOf = (alt: number) => BANDS.find((b) => alt >= b.min) ?? BANDS[BANDS.length - 1]

function SunPanel({ at }: { at: number }) {
  const { location, tz, selectedKey, fmt } = useApp()
  const d = useMemo(() => {
    const obs = makeObserver(location)
    const p = zonedParts(keyNoon(selectedKey, tz), tz)
    const midnight = zonedToUtc(p.year, p.month, p.day, 0, 0, tz)
    const next = zonedToUtc(p.year, p.month, p.day + 1, 0, 0, tz)
    const span = next - midnight
    // Altitude every 6 minutes, merged into twilight bands.
    const segs: { key: string; from: number; to: number; color: string; label: string }[] = []
    const N = 240
    for (let i = 0; i < N; i++) {
      const t = midnight + ((i + 0.5) / N) * span
      const b = bandOf(bodyPosition(A.Body.Sun, obs, t, false).alt)
      const last = segs[segs.length - 1]
      if (last && last.key === b.key) last.to = (i + 1) / N
      else segs.push({ key: b.key, from: i / N, to: (i + 1) / N, color: b.color, label: b.label })
    }
    const nt = nightTimes(obs, keyNoon(selectedKey, tz))
    const rise = A.SearchRiseSet(A.Body.Sun, obs, +1, toTime(midnight), 1)
    const set = A.SearchRiseSet(A.Body.Sun, obs, -1, toTime(midnight), 1)
    const noon = A.SearchHourAngle(A.Body.Sun, obs, 0, toTime(midnight))
    const time = toTime(at)
    const distAu = A.GeoVector(A.Body.Sun, time, true).Length()
    const pos = bodyPosition(A.Body.Sun, obs, at)
    const eqj = A.Equator(A.Body.Sun, time, obs, false, true)
    const year = new Date(at).getUTCFullYear()
    const seasons = [A.Seasons(year), A.Seasons(year + 1)].flatMap((s) => [
      { name: 'March equinox', t: s.mar_equinox.date.getTime() },
      { name: 'June solstice', t: s.jun_solstice.date.getTime() },
      { name: 'September equinox', t: s.sep_equinox.date.getTime() },
      { name: 'December solstice', t: s.dec_solstice.date.getTime() },
    ])
    const season = seasons.find((s) => s.t > at)
    return {
      segs,
      midnight,
      span,
      nt,
      rise: rise?.date.getTime() ?? null,
      set: set?.date.getTime() ?? null,
      noon: noon.time.date.getTime(),
      noonAlt: noon.hor.altitude,
      distAu,
      diam: 2 * Math.asin(695700 / (distAu * AU_KM)) * R2D * 60,
      pos,
      con: A.Constellation(eqj.ra, eqj.dec).name,
      season,
    }
  }, [at, location, tz, selectedKey])
  const nowFrac = (at - d.midnight) / d.span
  const dayLen = d.rise != null && d.set != null && d.set > d.rise ? d.set - d.rise : null
  return (
    <Card className="order-4 @container" title="Sun & twilight" icon={<Sun />}>
      <div className="relative">
        <div className="flex h-9 overflow-hidden rounded-lg border border-line" role="img" aria-label={`Daylight and twilight across ${fmtDate(d.midnight + d.span / 2, tz, 'long')}`}>
          {d.segs.map((s, i) => (
            <div key={i} title={`${s.label}: ${fmt(d.midnight + s.from * d.span)}–${fmt(d.midnight + s.to * d.span)}`} style={{ width: `${(s.to - s.from) * 100}%`, background: s.color }} />
          ))}
        </div>
        {nowFrac >= 0 && nowFrac <= 1 && <div className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-ink shadow-[0_0_6px_var(--c-text)]" style={{ left: `calc(${nowFrac * 100}% - 1px)` }} aria-hidden />}
        <div className="mono mt-1 flex justify-between text-[10px] text-faint">
          {['00', '06', '12', '18', '24'].map((h) => (
            <span key={h}>{h}</span>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
        {BANDS.map((b) => (
          <span key={b.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-line" style={{ background: b.color }} aria-hidden />
            {b.label}
          </span>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 @[440px]:grid-cols-3">
        <Readout label="Sunrise" value={fmt(d.rise)} />
        <Readout label="Sunset" value={fmt(d.set)} />
        <Readout label="Day length" value={dayLen ? fmtDuration(dayLen) : '—'} />
        <Readout label="Solar noon" value={fmt(d.noon)} sub={`${Math.round(d.noonAlt)}° high`} />
        <Readout label="Astro dark" value={d.nt.astroDusk ? `${fmt(d.nt.astroDusk)}` : '—'} sub={d.nt.astroDawn ? `until ${fmt(d.nt.astroDawn)}` : 'no full darkness'} />
        <Readout label="Earth–Sun" value={`${d.distAu.toFixed(4)} AU`} sub={`disk ${d.diam.toFixed(1)}′`} />
      </div>
      <p className="mono mt-2 text-[11px] text-muted">
        Sun in {d.con} · now {signed(d.pos.alt)}° · {d.season ? `${d.season.name} ${fmtDate(d.season.t, tz, 'year')}` : ''}
      </p>
    </Card>
  )
}

// =====================================================================================
// Mission clock
// =====================================================================================

function ClockPanel() {
  const { location, tz } = useApp()
  const now = useClock()
  const jd = julianDate(now)
  const gmst = lstHours(now, 0)
  const lst = lstHours(now, location.lon)
  const hms = (h: number) => {
    const s = Math.floor(h * 3600)
    return `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }
  const time = (zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now)
  const p = zonedParts(now, 'UTC')
  const doy = Math.floor((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 0)) / DAY)
  return (
    <Card className="order-5" title="Mission clock" icon={<Clock3 />}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Readout label="UTC" value={time('UTC')} sub={new Date(now).toISOString().slice(0, 10)} />
        <Readout label={`Local · ${tz.split('/').pop()?.replace(/_/g, ' ')}`} value={time(tz)} sub={fmtDate(now, tz, 'long')} />
        <Readout label="Local sidereal" value={hms(lst)} sub="RA on your meridian" />
        <Readout label="Greenwich sidereal" value={hms(gmst)} />
        <Readout label="Julian date" value={jd.toFixed(5)} />
        <Readout label="Modified JD" value={(jd - 2400000.5).toFixed(5)} />
        <Readout label="Day of year" value={String(doy).padStart(3, '0')} sub={`${p.year}`} />
        <Readout label="Unix time" value={Math.floor(now / 1000).toString()} />
      </div>
    </Card>
  )
}

// =====================================================================================

export function SolarTab() {
  const { now } = useApp()
  const [selected, setSelected] = useState<PlanetName>('Jupiter')
  const rows = usePlanetRows(now)
  return (
    <div className="flex flex-col gap-4 land:grid land:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] land:items-start land:gap-5">
      <div className="stagger contents land:flex land:flex-col land:gap-4">
        <Orrery selected={selected} onSelect={setSelected} />
        <ClockPanel />
      </div>
      <div className="stagger contents land:flex land:flex-col land:gap-4">
        <PlanetTable rows={rows} selected={selected} onSelect={setSelected} />
        <div className="contents land-xl:order-3 land-xl:grid land-xl:grid-cols-2 land-xl:items-start land-xl:gap-4">
          <MoonPanel at={now} />
          <SunPanel at={now} />
        </div>
      </div>
    </div>
  )
}
