/**
 * "Tonight's Hot Thing to Observe" — ranks planets, the Moon, active meteor showers and
 * deep-sky objects for a given night, site, Bortle class, Moon phase and gear, and writes
 * plain-English observing instructions (where to look, what you'll see, how to star-hop).
 */
import * as A from 'astronomy-engine'
import type { DeepSkyObject, Gear, NightForecast, ObsLocation } from '../types'
import { BRIGHT_STARS } from '../data/stars'
import { METEOR_SHOWERS } from '../data/meteorShowers'
import {
  BODY,
  D2R,
  PLANETS,
  type PlanetName,
  airmass,
  altAz,
  angSep,
  bodyPosition,
  compassWords,
  fmtDirection,
  handMeasure,
  lstHours,
  makeObserver,
  makePrecessor,
  moonPhaseName,
  planetDisk,
  sunAltitude,
  sunElongation,
} from './astro'
import { isShowerActive, moonLimitPenalty, nakedEyeLimit, showerRates } from './meteors'

export type TargetKind = 'planet' | 'moon' | 'meteor' | 'dso'

export interface TrackPoint {
  t: number
  alt: number
  az: number
}

export interface RankedTarget {
  id: string
  name: string
  kind: TargetKind
  type: string
  con?: string
  mag: number | null
  score: number
  peakTime: number
  peakAlt: number
  peakAz: number
  direction: string
  moonSep: number | null
  moonUpAtPeak: boolean
  visibleFrom: number | null
  visibleTo: number | null
  track: TrackPoint[]
  looks: Record<Gear, string>
  steps: string[]
  reasons: string[]
  difficulty: 'Easy' | 'Moderate' | 'Challenging' | 'Beyond reach'
  extra?: string
  dso?: DeepSkyObject
}

export interface RankContext {
  loc: ObsLocation
  night: NightForecast
  gear: Gear
  bortle: number
  catalog: DeepSkyObject[]
  fmtTime: (ms: number) => string
}

const MIN = 60000
const STEP = 15 * MIN
const GEAR_GAIN: Record<Gear, number> = { naked: 0, binoculars: 3.0, telescope: 5.5 }
const DIFFUSE = new Set(['Galaxy', 'Galaxy Pair', 'Galaxy Trio', 'Galaxy Group', 'Nebula', 'Emission Nebula', 'Reflection Nebula', 'Supernova Remnant', 'Dark Nebula', 'Star Cloud'])
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function effectiveMag(o: DeepSkyObject, alt: number): number {
  let m = o.mag
  const size = Math.max(0.2, o.sizeArcmin)
  if (DIFFUSE.has(o.type)) m += Math.max(0, 0.9 * Math.log10(size / 4))
  else if (o.type === 'Globular Cluster') m += Math.max(0, 0.4 * Math.log10(size / 4))
  else if (o.type === 'Planetary Nebula' && size > 3) m += 0.6 * Math.log10(size / 3) + 0.3
  return m + 0.25 * (airmass(Math.max(alt, 3)) - 1)
}

// ---------------------------------------------------------------------------------------
// Shared per-night context (time grid, Moon track, guide stars)

interface MoonPt {
  alt: number
  az: number
  ra: number
  dec: number
}

interface NightGrid {
  times: number[]
  lst: number[]
  sunAlt: number[]
  moon: MoonPt[]
  moonIllum: number
  precess: (ra: number, dec: number) => { ra: number; dec: number }
  stars: { name: string; mag: number; ra: number; dec: number }[]
}

function buildGrid(loc: ObsLocation, night: NightForecast): NightGrid {
  const obs = makeObserver(loc)
  const start = (night.sunset ?? night.darkStart) + 20 * MIN
  const end = (night.sunrise ?? night.darkEnd) - 20 * MIN
  const times: number[] = []
  for (let t = start; t <= end; t += STEP) times.push(t)
  const mid = (night.darkStart + night.darkEnd) / 2
  const precess = makePrecessor(mid)
  return {
    times,
    lst: times.map((t) => lstHours(t, loc.lon)),
    sunAlt: times.map((t) => (t >= night.darkStart && t <= night.darkEnd ? -20 : sunAltitude(obs, t))),
    moon: times.map((t) => bodyPosition(A.Body.Moon, obs, t)),
    moonIllum: night.moonIllum,
    precess,
    stars: BRIGHT_STARS.map((s) => ({ ...s, ...precess(s.ra, s.dec) })),
  }
}

// ---------------------------------------------------------------------------------------
// Star-hopping helpers

function relativePhrase(fromAlt: number, fromAz: number, toAlt: number, toAz: number): string {
  const dUp = toAlt - fromAlt
  let dAz = toAz - fromAz
  if (dAz > 180) dAz -= 360
  if (dAz < -180) dAz += 360
  const dRight = dAz * Math.cos(((fromAlt + toAlt) / 2) * D2R)
  const dist = Math.hypot(dUp, dRight) || 1
  const v = dUp > 0 ? 'above' : 'below'
  const h = dRight > 0 ? 'to the right' : 'to the left'
  if (Math.abs(dUp) < 0.35 * dist) return h === 'to the right' ? 'to the right of' : 'to the left of'
  if (Math.abs(dRight) < 0.35 * dist) return `${v}`
  return `${v} and ${h} of`
}

function generatedHop(grid: NightGrid, loc: ObsLocation, name: string, ra: number, dec: number, peakIdx: number, alt: number, az: number): string | null {
  const lst = grid.lst[peakIdx]
  let best: { name: string; mag: number; sep: number; alt: number; az: number; cost: number } | null = null
  for (const s of grid.stars) {
    if (s.name === name) continue
    const sep = angSep(s.ra, s.dec, ra, dec)
    if (sep < 1 || sep > 30) continue
    const h = altAz(s.ra, s.dec, loc.lat, lst)
    if (h.alt < 10) continue
    const cost = sep + 3 * Math.max(0, s.mag - 1.5)
    if (!best || cost < best.cost) best = { name: s.name, mag: s.mag, sep, alt: h.alt, az: h.az, cost }
  }
  if (!best) return null
  const rel = relativePhrase(best.alt, best.az, alt, az)
  const where = rel === 'above' || rel === 'below' ? `${rel} ${best.name}` : `${rel} ${best.name}`
  return `Find ${best.name} (mag ${best.mag.toFixed(1)}). ${name} sits ${best.sep.toFixed(best.sep < 10 ? 1 : 0)}° — ${handMeasure(best.sep)} — ${where} at that time.`
}

function pointingStep(fmtTime: (ms: number) => string, t: number, alt: number, az: number): string {
  if (alt >= 75) return `Around ${fmtTime(t)}, look almost straight overhead (${Math.round(alt)}° up), slightly toward the ${compassWords(az)} (${fmtDirection(az)}). A reclining chair saves your neck.`
  return `Around ${fmtTime(t)}, face ${compassWords(az)} (${fmtDirection(az)}) and look ${Math.round(alt)}° up — ${handMeasure(alt)} above the horizon.`
}

function moonStep(grid: NightGrid, night: NightForecast, idx: number, sep: number | null, fmtTime: (ms: number) => string): string | null {
  const m = grid.moon[idx]
  if (m.alt <= 0) return 'The Moon is below the horizon at this time — ideal contrast.'
  const pct = Math.round(grid.moonIllum * 100)
  if (sep != null && sep < 15)
    return `The ${pct}%-lit Moon is only ${Math.round(sep)}° away — keep it out of the field of view${night.moonset && night.moonset > grid.times[idx] ? ` or wait until moonset at ${fmtTime(night.moonset)}` : ''}.`
  if (grid.moonIllum > 0.6) return `A ${pct}%-lit Moon is up ${Math.round(sep ?? 0)}° away; faint detail will be muted.`
  return null
}

function gearTip(gear: Gear, kind: TargetKind, mag: number | null = null): string {
  if (kind === 'meteor') return 'No optics needed: lie back on a reclining chair, look about 45° up and 30–40° away from the radiant, and give your eyes 20 minutes to adapt.'
  if (gear === 'telescope')
    return kind === 'planet' || kind === 'moon'
      ? 'Centre it with the finder at low power, then step up to 120–200×; wait for moments of steady air.'
      : 'Centre it at your lowest power (widest eyepiece) first, then try higher magnification. Averted vision brings out faint detail.'
  if (gear === 'binoculars') return 'Brace your elbows on a car roof or use a tripod adapter, then sweep slowly — steadiness doubles what you see.'
  if (mag != null && mag < 4) return 'Easy to see even from town. Once found, use averted vision (look slightly to one side) to pick out more detail.'
  return 'Use averted vision: look slightly to one side and the faint glow pops out.'
}

// ---------------------------------------------------------------------------------------
// What it looks like

function dsoLooks(o: DeepSkyObject, bortle: number): Record<Gear, string> {
  const nakedOk = o.mag <= nakedEyeLimit(bortle) - (DIFFUSE.has(o.type) ? 1.5 : 0.5)
  const naked = (yes: string) => (nakedOk ? yes : `Not visible to the naked eye from a Bortle ${bortle} sky (mag ${o.mag.toFixed(1)}).`)
  switch (o.type) {
    case 'Globular Cluster':
      return {
        naked: naked('A faint fuzzy “star” — use averted vision.'),
        binoculars: 'A round, glowing ball, brighter toward the centre — like a fuzzy star.',
        telescope: 'At 100×+ the edges resolve into a swarm of pin-point stars; larger apertures resolve right into the core.',
      }
    case 'Open Cluster':
      return {
        naked: naked(o.sizeArcmin > 40 ? 'A misty patch or sprinkle of stars.' : 'A small hazy spot.'),
        binoculars: o.sizeArcmin > 40 ? 'Often the best view: dozens of stars filling the field.' : 'A compact scattering of stars against a faint glow.',
        telescope: o.sizeArcmin > 60 ? 'Too big for most eyepieces — use your lowest power or binoculars.' : 'A rich field of stars; look for coloured members and star chains.',
      }
    case 'Galaxy':
    case 'Galaxy Pair':
    case 'Galaxy Trio':
    case 'Galaxy Group':
      return {
        naked: naked('An elongated faint glow — use averted vision.'),
        binoculars: o.mag < 7.5 ? 'An oval smudge with a brighter core.' : 'At best a tiny faint smudge — needs dark skies.',
        telescope: o.mag < 8.5 ? 'An oval glow with a bright core; dark skies reveal dust lanes or spiral structure at 50–100×.' : 'A faint, small oval glow — darker skies make a huge difference.',
      }
    case 'Cluster with Nebula':
      return {
        naked: naked('A hazy knot of light, sometimes with a few stars showing.'),
        binoculars: 'A small group of stars wrapped in a soft glow.',
        telescope: 'Low power shows the cluster stars; a UHC filter brings out the surrounding nebula.',
      }
    case 'Dark Nebula':
      return o.mag < 6
        ? {
            naked: nakedOk ? 'A dark hole in the Milky Way where the stars seem to vanish.' : 'Needs a dark sky where the Milky Way is bright enough to show a gap.',
            binoculars: 'Sweep across it: the star fields thin out dramatically inside the dark cloud.',
            telescope: 'Too large for a telescope — binoculars or the naked eye show it best.',
          }
        : {
            naked: 'Not visible to the naked eye.',
            binoculars: 'Not visible in binoculars.',
            telescope: 'A dark notch against a faint glowing backdrop — needs a large aperture, a dark sky and often an H-beta filter.',
          }
    case 'Asterism':
      return {
        naked: naked('A small star pattern.'),
        binoculars: 'A distinctive little pattern of stars — binoculars usually frame it best.',
        telescope: 'Use your lowest power; at high magnification the pattern falls apart.',
      }
    case 'Nebula':
    case 'Emission Nebula':
    case 'Reflection Nebula':
    case 'Supernova Remnant':
      return {
        naked: naked('A faint misty patch in the Milky Way.'),
        binoculars: 'A soft glowing cloud with embedded stars.',
        telescope: 'Low power plus a UHC/OIII filter boosts contrast — look for dark lanes and wispy edges.',
      }
    case 'Planetary Nebula':
      return {
        naked: 'Not visible to the naked eye.',
        binoculars: o.sizeArcmin > 5 ? 'A small round glow.' : 'Indistinguishable from a star.',
        telescope: 'A small disk or ring — try 100–200× and an OIII filter; some appear to “blink” with averted vision.',
      }
    case 'Double Star':
      return {
        naked: o.id === 'Mizar' ? 'Sharp eyes see Alcor beside Mizar.' : 'A single star.',
        binoculars: o.id === 'Mizar' ? 'Mizar and Alcor clearly separated.' : 'Still a single star in most binoculars.',
        telescope: 'Splits cleanly at 30–100× — note the contrasting colours.',
      }
    default:
      return {
        naked: naked('A hazy patch.'),
        binoculars: 'A glowing patch rich in stars.',
        telescope: 'Use low power to frame the whole field.',
      }
  }
}

function planetLooks(name: PlanetName, disk: ReturnType<typeof planetDisk>): Record<Gear, string> {
  const d = disk.diameter.toFixed(disk.diameter < 10 ? 1 : 0)
  const lit = Math.round(disk.phase * 100)
  switch (name) {
    case 'Jupiter':
      return {
        naked: `A brilliant cream-white “star” (mag ${disk.mag.toFixed(1)}) that does not twinkle.`,
        binoculars: 'Hold steady: up to four Galilean moons line up beside the tiny disk.',
        telescope: `A ${d}″ disk with two dark cloud belts; at 150× look for the Great Red Spot and moon shadows.`,
      }
    case 'Saturn':
      return {
        naked: `A steady golden star (mag ${disk.mag.toFixed(1)}).`,
        binoculars: 'Slightly oval — a hint of the rings at 15×+.',
        telescope: `Rings unmistakable from 30× (tilted ${Math.abs(disk.ringTilt ?? 0).toFixed(1)}° to us); Titan is the 8th-mag “star” nearby.`,
      }
    case 'Mars':
      return {
        naked: `An orange-red point (mag ${disk.mag.toFixed(1)}).`,
        binoculars: 'A clear orange colour; no detail.',
        telescope: disk.diameter > 10 ? `A ${d}″ disk: look for the white polar cap and dark surface markings at 150×+.` : `A small ${d}″ disk — little detail until Mars comes closer.`,
      }
    case 'Venus':
      return {
        naked: `The brightest point in the sky (mag ${disk.mag.toFixed(1)}).`,
        binoculars: lit < 50 ? 'Its crescent shape may just show if held very steady.' : 'A dazzling point — no phase visible.',
        telescope: `Shows a ${lit}%-lit phase like a tiny Moon (${d}″). Observe in twilight to cut the glare.`,
      }
    case 'Mercury':
      return {
        naked: `A pinkish star low in twilight (mag ${disk.mag.toFixed(1)}).`,
        binoculars: 'Sweep the twilight glow just above the horizon — never point near the Sun.',
        telescope: `A tiny ${lit}%-lit phase (${d}″); low altitude makes it shimmer.`,
      }
    case 'Uranus':
      return {
        naked: disk.mag < 5.8 ? 'At the edge of naked-eye visibility from very dark sites.' : 'Not visible to the naked eye.',
        binoculars: `A 6th-mag “star” (mag ${disk.mag.toFixed(1)}) — confirm with a chart.`,
        telescope: `A tiny pale blue-green disk (${d}″) at 100×+.`,
      }
    case 'Neptune':
      return {
        naked: 'Not visible to the naked eye.',
        binoculars: `An 8th-mag “star” (mag ${disk.mag.toFixed(1)}) — needs a finder chart.`,
        telescope: `A tiny blue dot (${d}″) at 150×+.`,
      }
  }
}

// ---------------------------------------------------------------------------------------
// Ranking

function peakOf(track: TrackPoint[], valid: (i: number) => boolean): number {
  let idx = -1
  for (let i = 0; i < track.length; i++) if (valid(i) && (idx < 0 || track[i].alt > track[idx].alt)) idx = i
  return idx
}

function visibleSpan(track: TrackPoint[], minAlt: number, valid: (i: number) => boolean): [number | null, number | null] {
  let a: number | null = null
  let b: number | null = null
  track.forEach((p, i) => {
    if (valid(i) && p.alt >= minAlt) {
      if (a == null) a = p.t
      b = p.t
    }
  })
  return [a, b]
}

function rankPlanets(ctx: RankContext, grid: NightGrid): RankedTarget[] {
  const { loc, gear, night, fmtTime } = ctx
  const obs = makeObserver(loc)
  const out: RankedTarget[] = []
  const mid = (night.darkStart + night.darkEnd) / 2
  const windy = night.alerts.some((a) => a.kind === 'wind')
  for (const name of PLANETS) {
    const body = BODY[name]
    const pos = grid.times.map((t) => bodyPosition(body, obs, t))
    const track = pos.map((p, i) => ({ t: grid.times[i], alt: p.alt, az: p.az }))
    const inner = name === 'Mercury' || name === 'Venus'
    const minAlt = inner ? 4 : 10
    const sunLimit = inner ? -4 : name === 'Jupiter' || name === 'Saturn' || name === 'Mars' ? -6 : -12
    const valid = (i: number) => grid.sunAlt[i] < sunLimit && track[i].alt > minAlt
    const pi = peakOf(track, valid)
    if (pi < 0) continue
    const disk = planetDisk(name, grid.times[pi])
    if (inner && sunElongation(body, mid) < 12) continue
    const base: Record<PlanetName, [number, number, number]> = {
      Jupiter: [70, 86, 98],
      Saturn: [58, 70, 97],
      Mars: disk.mag < -1 ? [78, 84, 95] : disk.mag < 0.6 ? [60, 64, 80] : [40, 40, 52],
      Venus: [80, 68, 78],
      Mercury: [64, 70, 68],
      Uranus: [disk.mag < 5.8 ? 15 : 0, 45, 56],
      Neptune: [0, 24, 44],
    }
    const gi = gear === 'naked' ? 0 : gear === 'binoculars' ? 1 : 2
    let score = base[name][gi]
    if (score <= 0) continue
    const peakAlt = track[pi].alt
    const af = clamp((peakAlt - 5) / 40, 0.25, 1)
    score *= 0.55 + 0.45 * af
    const m = grid.moon[pi]
    const sep = angSep(pos[pi].ra, pos[pi].dec, m.ra, m.dec)
    const reasons: string[] = []
    if (sep < 6 && m.alt > 0) {
      score += 5
      reasons.push(`Close pairing with the Moon (${sep.toFixed(1)}°)`)
    }
    if (windy && gear === 'telescope') score -= 5
    if (name === 'Mars' && disk.diameter > 12) reasons.push(`Mars is near opposition — disk ${disk.diameter.toFixed(1)}″`)
    if (name === 'Saturn') reasons.push(`Rings tilted ${Math.abs(disk.ringTilt ?? 0).toFixed(1)}°`)
    if (name === 'Jupiter') reasons.push(`Disk ${disk.diameter.toFixed(0)}″, mag ${disk.mag.toFixed(1)}`)
    if (inner) reasons.push(`${Math.round(sunElongation(body, grid.times[pi]))}° from the Sun — ${grid.times[pi] < mid ? 'evening' : 'morning'} sky`)
    reasons.push(`Peaks ${Math.round(peakAlt)}° up`)
    const [vf, vt] = visibleSpan(track, minAlt + 5, valid)
    const steps = [
      pointingStep(fmtTime, track[pi].t, peakAlt, track[pi].az),
      `${name} is the ${disk.mag < 0 ? 'brightest' : disk.mag < 1.5 ? 'bright' : 'faint'} point there — planets shine with a steady light instead of twinkling.`,
    ]
    const hop = disk.mag > 3 ? generatedHop(grid, loc, name, pos[pi].ra, pos[pi].dec, pi, peakAlt, track[pi].az) : null
    if (hop) steps.push(hop)
    steps.push(gearTip(gear, 'planet'))
    const ms = moonStep(grid, night, pi, sep, fmtTime)
    if (ms) steps.push(ms)
    out.push({
      id: name,
      name,
      kind: 'planet',
      type: 'Planet',
      mag: disk.mag,
      score: Math.round(clamp(score, 0, 100)),
      peakTime: track[pi].t,
      peakAlt,
      peakAz: track[pi].az,
      direction: fmtDirection(track[pi].az),
      moonSep: sep,
      moonUpAtPeak: m.alt > 0,
      visibleFrom: vf,
      visibleTo: vt,
      track,
      looks: planetLooks(name, disk),
      steps,
      reasons,
      difficulty: disk.mag < 2 ? 'Easy' : disk.mag < 6.5 ? 'Moderate' : 'Challenging',
      extra: `Disk ${disk.diameter.toFixed(1)}″`,
    })
  }
  return out
}

function rankMoon(ctx: RankContext, grid: NightGrid): RankedTarget | null {
  const { gear, night, fmtTime } = ctx
  const illum = grid.moonIllum
  if (illum < 0.04) return null
  const track = grid.moon.map((m, i) => ({ t: grid.times[i], alt: m.alt, az: m.az }))
  const valid = (i: number) => grid.sunAlt[i] < -6 && track[i].alt > 8
  const pi = peakOf(track, valid)
  if (pi < 0) return null
  const gi = gear === 'naked' ? 0 : gear === 'binoculars' ? 1 : 2
  const table: [number, number, number] =
    illum < 0.4 ? [66, 78, 86] : illum < 0.65 ? [48, 74, 90] : illum < 0.95 ? [38, 58, 74] : [34, 44, 55]
  const af = clamp((track[pi].alt - 8) / 40, 0.3, 1)
  const score = table[gi] * (0.6 + 0.4 * af)
  const phase = moonPhaseName(night.moonPhaseDeg)
  const crescent = illum < 0.4
  const [vf, vt] = visibleSpan(track, 10, valid)
  return {
    id: 'Moon',
    name: 'The Moon',
    kind: 'moon',
    type: phase,
    mag: -12.7 + 2.5 * (1 - illum) * 2,
    score: Math.round(score),
    peakTime: track[pi].t,
    peakAlt: track[pi].alt,
    peakAz: track[pi].az,
    direction: fmtDirection(track[pi].az),
    moonSep: 0,
    moonUpAtPeak: true,
    visibleFrom: vf,
    visibleTo: vt,
    track,
    looks: {
      naked: crescent ? 'A slim crescent — look for “earthshine” lighting the dark part.' : `${phase}, ${Math.round(illum * 100)}% lit; the dark “seas” (maria) are easy.`,
      binoculars: 'Craters line up along the terminator (the light/shadow boundary) in sharp relief.',
      telescope: illum > 0.95 ? 'Full Moon is flat-lit: look for bright ray systems around Tycho and Copernicus; use a Moon filter.' : 'Scan the terminator at 100–200×: crater walls, central peaks and mountain shadows change by the hour.',
    },
    steps: [pointingStep(fmtTime, track[pi].t, track[pi].alt, track[pi].az), gearTip(gear, 'moon'), 'Observe the Moon at the end of your session — its glare resets your dark adaptation.'],
    reasons: [`${Math.round(illum * 100)}% illuminated`, `Peaks ${Math.round(track[pi].alt)}° up`],
    difficulty: 'Easy',
  }
}

function rankShowers(ctx: RankContext, grid: NightGrid): RankedTarget[] {
  const { loc, gear, bortle, night, fmtTime } = ctx
  const out: RankedTarget[] = []
  const mid = (night.darkStart + night.darkEnd) / 2
  const darkIdx = grid.times.map((t, i) => [t, i] as const).filter(([t]) => t >= night.darkStart && t <= night.darkEnd)
  if (darkIdx.length === 0) return out
  for (const sh of METEOR_SHOWERS) {
    if (!isShowerActive(sh, mid)) continue
    const times = darkIdx.map(([t]) => t)
    const { rates, deltaDays, zhrNow } = showerRates(sh, loc, bortle, times)
    let best = rates[0]
    for (const r of rates) if (r.rate > best.rate) best = r
    if (!best || best.rate < 2) continue
    const gi = darkIdx[rates.indexOf(best)][1]
    // Meteors are a naked-eye event; a strong shower near peak should outrank any showpiece.
    const score = clamp(best.rate / 20, 0, 1) * 55 + (gear === 'naked' ? 30 : 18) + (Math.abs(deltaDays) < 1 ? 15 : Math.abs(deltaDays) < 2 ? 6 : 0)
    const track = grid.times.map((t, i) => ({ t, ...altAz(sh.ra, sh.dec, loc.lat, grid.lst[i]) }))
    const lookAz = (best.radiantAz + 180) % 360
    const peakNight = Math.abs(deltaDays) < 0.75
    out.push({
      id: `shower-${sh.id}`,
      name: sh.name,
      kind: 'meteor',
      type: 'Meteor Shower',
      mag: null,
      score: Math.round(clamp(score, 0, 100)),
      peakTime: best.t,
      peakAlt: best.radiantAlt,
      peakAz: best.radiantAz,
      direction: fmtDirection(best.radiantAz),
      moonSep: null,
      moonUpAtPeak: grid.moon[gi].alt > 0,
      visibleFrom: rates.find((r) => r.rate >= 2)?.t ?? null,
      visibleTo: [...rates].reverse().find((r) => r.rate >= 2)?.t ?? null,
      track,
      looks: {
        naked: `Expect ~${Math.round(best.rate)} meteors/hour around ${fmtTime(best.t)} from your Bortle ${bortle} sky (${sh.speed} km/s, ${sh.speed > 55 ? 'fast streaks' : 'slower, longer trails'}).`,
        binoculars: 'Binoculars are too narrow for meteors — keep them for lingering trains.',
        telescope: 'Not a telescope target — set the scope aside and lie back.',
      },
      steps: [
        `The radiant is ${fmtDirection(best.radiantAz)}, ${Math.round(best.radiantAlt)}° up at ${fmtTime(best.t)}. Meteors streak away from it in all directions.`,
        `Look about 45° up toward the ${compassWords(lookAz)} or straight overhead — wherever the sky is darkest.`,
        gearTip(gear, 'meteor'),
        sh.notes,
      ],
      reasons: [
        peakNight ? 'Peak night!' : `${Math.abs(deltaDays).toFixed(1)} days ${deltaDays < 0 ? 'before' : 'after'} peak`,
        `ZHR ≈ ${Math.round(zhrNow)}`,
        grid.moon[gi].alt > 0 ? `Moon ${Math.round(grid.moonIllum * 100)}% up` : 'Moon down at best time',
      ],
      difficulty: 'Easy',
      extra: `~${Math.round(best.rate)}/h`,
    })
  }
  return out
}

/** Evaluate one catalog object for the night (used by both ranking and the explorer). */
export function evaluateDso(o: DeepSkyObject, ctx: RankContext, grid: NightGrid): RankedTarget {
  const { loc, gear, bortle, night, fmtTime } = ctx
  const eq = grid.precess(o.ra, o.dec)
  const track = grid.times.map((t, i) => ({ t, ...altAz(eq.ra, eq.dec, loc.lat, grid.lst[i]) }))
  const isDark = (i: number) => grid.times[i] >= night.darkStart && grid.times[i] <= night.darkEnd
  let pi = peakOf(track, isDark)
  if (pi < 0) pi = peakOf(track, () => true)
  const p = track[pi]
  const m = grid.moon[pi]
  const sep = angSep(eq.ra, eq.dec, m.ra, m.dec)
  const diffuse = DIFFUSE.has(o.type)
  const limit = nakedEyeLimit(bortle) + GEAR_GAIN[gear] - moonLimitPenalty(m.alt, grid.moonIllum) * (diffuse ? 1.3 : 1) - (diffuse && bortle >= 6 ? 0.5 : 0)
  const margin = limit - effectiveMag(o, Math.max(5, p.alt))
  const [vf, vt] = visibleSpan(track, 20, isDark)
  const hoursUp = vf != null && vt != null ? (vt - vf) / 3600000 : 0
  const reasons: string[] = []
  let score = 0
  const visible = p.alt >= 15 && margin >= -0.3
  if (visible) {
    score += o.showpiece * 4.5
    score += clamp(margin, 0, 3) * 6
    score += ((clamp(p.alt, 15, 75) - 15) / 60) * 20
    score += o.gear.includes(gear) ? 12 : 3
    score += Math.min(hoursUp, 4) * 1.25
    if (m.alt > 0 && sep < 20) {
      score -= 12
      reasons.push(`Moon only ${Math.round(sep)}° away`)
    }
    if (m.alt > 0 && grid.moonIllum > 0.6 && diffuse) {
      score -= 8
      reasons.push('Moonlight mutes faint nebulosity')
    }
    if (o.showpiece >= 9) reasons.push('Showpiece object')
    if (o.gear.includes(gear)) reasons.push(`Great in ${gear === 'naked' ? 'naked-eye' : gear} view`)
    reasons.push(`Peaks ${Math.round(p.alt)}° up`)
  }
  const difficulty: RankedTarget['difficulty'] = margin < -0.3 ? 'Beyond reach' : margin > 2.5 ? 'Easy' : margin > 1 ? 'Moderate' : 'Challenging'
  const steps = [pointingStep(fmtTime, p.t, p.alt, p.az)]
  if (o.hop) steps.push(`Star-hop: ${o.hop}`)
  const gen = generatedHop(grid, loc, o.name !== o.id ? `${o.id}` : o.id, eq.ra, eq.dec, pi, p.alt, p.az)
  if (gen) steps.push(o.hop ? `Quick check: ${gen}` : gen)
  steps.push(gearTip(gear, 'dso', o.mag))
  const ms = moonStep(grid, night, pi, sep, fmtTime)
  if (ms) steps.push(ms)
  return {
    id: o.id,
    name: o.name !== o.id ? `${o.id} · ${o.name}` : o.id,
    kind: 'dso',
    type: o.type,
    con: o.con,
    mag: o.mag,
    score: Math.round(clamp(score * 0.96, 0, 100)),
    peakTime: p.t,
    peakAlt: p.alt,
    peakAz: p.az,
    direction: fmtDirection(p.az),
    moonSep: sep,
    moonUpAtPeak: m.alt > 0,
    visibleFrom: vf,
    visibleTo: vt,
    track,
    looks: dsoLooks(o, bortle),
    steps,
    reasons,
    difficulty,
    extra: `${o.size}`,
    dso: o,
  }
}

export interface RankResult {
  all: RankedTarget[]
  hot: RankedTarget[]
  grid: NightGrid
}

export function rankTargets(ctx: RankContext): RankResult {
  const grid = buildGrid(ctx.loc, ctx.night)
  const planets = rankPlanets(ctx, grid)
  const moon = rankMoon(ctx, grid)
  const showers = rankShowers(ctx, grid)
  const dsos = ctx.catalog.map((o) => evaluateDso(o, ctx, grid))
  const all = [...planets, ...(moon ? [moon] : []), ...showers, ...dsos].sort((a, b) => b.score - a.score)
  const hot = all.filter((t) => t.score > 0).slice(0, 3)
  return { all, hot, grid }
}

export type { NightGrid }
