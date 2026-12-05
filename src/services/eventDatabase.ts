/**
 * Near-future + far-future event database.
 *
 *  - Algorithmic engine (astronomy-engine): lunar & solar eclipses, Mercury transits, planetary
 *    oppositions, greatest elongations, close conjunctions (< 3°), equinoxes/solstices,
 *    full/new moons incl. supermoons & blue moons, annual meteor-shower peaks with local Moon
 *    interference, and deep-sky "at its best" dates — for any year 2026–2050+.
 *  - Data layer: the bundled src/data/events.json (comets, missions, deep-sky catalog) merged
 *    with a remote copy fetched from GitHub whenever the device is online, cached in
 *    localStorage so the merged database survives offline field trips.
 */
import * as A from 'astronomy-engine'
import bundledJson from '../data/events.json'
import { METEOR_SHOWERS } from '../data/meteorShowers'
import type { DataEvent, DeepSkyObject, EventCategory, EventDb, ObsLocation, SkyEvent, Verdict } from '../types'
import { BODY, NAKED_EYE_PLANETS, R2D, type PlanetName, bodyPosition, fmtDirection, makeObserver, makePrecessor, altAz, lstHours, planetDisk, sunAltitude, toTime } from '../lib/astro'
import { getJson, isOnline } from '../lib/http'
import { moonInterference, moonLimitPenalty, nakedEyeLimit, showerPeakTime } from '../lib/meteors'
import { KEYS, load, save } from '../lib/storage'
import { fmtDate, fmtTime, zonedParts } from '../lib/time'

const MIN = 60000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

// =======================================================================================
// Database: bundled + remote merge
// =======================================================================================

export const BUNDLED_DB = bundledJson as unknown as EventDb

export function defaultRemoteDbUrl(): string {
  return `https://raw.githubusercontent.com/${__GITHUB_REPO__}/main/src/data/events.json`
}

export interface SyncMeta {
  syncedAt: number | null
  lastAttempt: number | null
  dataVersion: string | null
  lastError: string | null
  added: number
  updated: number
}

const EMPTY_META: SyncMeta = { syncedAt: null, lastAttempt: null, dataVersion: null, lastError: null, added: 0, updated: 0 }

export function getSyncMeta(): SyncMeta {
  return { ...EMPTY_META, ...load<Partial<SyncMeta>>(KEYS.syncMeta, {}) }
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Validate and normalise an untrusted remote database document. */
const isGear = (g: unknown): boolean => g === 'naked' || g === 'binoculars' || g === 'telescope'

export function validateDb(raw: unknown): EventDb {
  if (!raw || typeof raw !== 'object') throw new Error('Not a JSON object')
  const r = raw as Record<string, unknown>
  const events = Array.isArray(r.events) ? r.events : []
  const deepSky = Array.isArray(r.deepSky) ? r.deepSky : []
  const cleanEvents: DataEvent[] = []
  for (const e of events as Record<string, unknown>[]) {
    if (!e || typeof e.id !== 'string' || typeof e.title !== 'string' || typeof e.date !== 'string') continue
    if (Number.isNaN(Date.parse(e.date))) continue
    cleanEvents.push({
      id: e.id,
      title: e.title.slice(0, 200),
      category: (typeof e.category === 'string' ? e.category : 'other') as DataEvent['category'],
      date: e.date,
      endDate: typeof e.endDate === 'string' ? e.endDate : undefined,
      dateConfidence: e.dateConfidence === 'approximate' ? 'approximate' : 'exact',
      description: typeof e.description === 'string' ? e.description.slice(0, 2000) : '',
      ra: isNum(e.ra) ? e.ra : undefined,
      dec: isNum(e.dec) ? e.dec : undefined,
      mag: isNum(e.mag) ? e.mag : undefined,
      gear: Array.isArray(e.gear) ? (e.gear.filter(isGear) as DataEvent['gear']) : undefined,
      link: typeof e.link === 'string' && /^https:\/\//.test(e.link) ? e.link : undefined,
    })
  }
  const cleanDso: DeepSkyObject[] = []
  for (const o of deepSky as Record<string, unknown>[]) {
    if (!o || typeof o.id !== 'string' || !isNum(o.ra) || !isNum(o.dec) || !isNum(o.mag)) continue
    cleanDso.push({
      id: o.id,
      name: typeof o.name === 'string' ? o.name : o.id,
      type: typeof o.type === 'string' ? o.type : 'Deep Sky',
      con: typeof o.con === 'string' ? o.con : '',
      ra: o.ra,
      dec: o.dec,
      mag: o.mag,
      sizeArcmin: isNum(o.sizeArcmin) ? o.sizeArcmin : 5,
      size: typeof o.size === 'string' ? o.size : '',
      showpiece: isNum(o.showpiece) ? o.showpiece : 3,
      gear: Array.isArray(o.gear) && o.gear.some(isGear) ? (o.gear.filter(isGear) as DeepSkyObject['gear']) : ['telescope'],
      catalog: typeof o.catalog === 'string' ? o.catalog : 'NGC/IC',
      alias: typeof o.alias === 'string' ? o.alias : undefined,
      hop: typeof o.hop === 'string' ? o.hop : undefined,
      caldwell: Array.isArray(o.caldwell) && o.caldwell.every(isNum) ? (o.caldwell as number[]) : undefined,
    })
  }
  if (cleanEvents.length === 0 && cleanDso.length === 0) throw new Error('No events or deep-sky objects found')
  return {
    schemaVersion: isNum(r.schemaVersion) ? r.schemaVersion : 1,
    dataVersion: typeof r.dataVersion === 'string' ? r.dataVersion : 'remote',
    updated: typeof r.updated === 'string' ? r.updated : new Date().toISOString(),
    notes: typeof r.notes === 'string' ? r.notes : undefined,
    events: cleanEvents,
    deepSky: cleanDso,
  }
}

function mergeById<T extends { id: string }>(base: T[], over: T[]): T[] {
  const map = new Map(base.map((x) => [x.id, x]))
  for (const x of over) map.set(x.id, x)
  return [...map.values()]
}

let mergedCache: EventDb | null = null

export function getMergedDb(): EventDb {
  if (mergedCache) return mergedCache
  const remote = load<EventDb | null>(KEYS.remoteDb, null)
  if (!remote) {
    mergedCache = BUNDLED_DB
    return mergedCache
  }
  mergedCache = {
    ...BUNDLED_DB,
    dataVersion: remote.dataVersion > BUNDLED_DB.dataVersion ? remote.dataVersion : BUNDLED_DB.dataVersion,
    updated: remote.updated,
    events: mergeById(BUNDLED_DB.events, remote.events),
    deepSky: mergeById(BUNDLED_DB.deepSky, remote.deepSky),
  }
  return mergedCache
}

export interface SyncResult {
  ok: boolean
  added: number
  updated: number
  dataVersion: string | null
  error?: string
}

/** Fetch the remote JSON, validate it and merge it into the local database. */
export async function syncRemoteDb(url: string): Promise<SyncResult> {
  const meta = getSyncMeta()
  meta.lastAttempt = Date.now()
  if (!isOnline()) {
    meta.lastError = 'Offline'
    save(KEYS.syncMeta, meta)
    return { ok: false, added: 0, updated: 0, dataVersion: meta.dataVersion, error: 'Offline' }
  }
  try {
    const remote = validateDb(await getJson<unknown>(url, 20000))
    const before = getMergedDb()
    const beforeMap = new Map<string, string>([...before.events, ...before.deepSky].map((x) => [x.id, JSON.stringify(x)]))
    let added = 0
    let updated = 0
    for (const x of [...remote.events, ...remote.deepSky]) {
      const prev = beforeMap.get(x.id)
      if (prev == null) added++
      else if (prev !== JSON.stringify(x)) updated++
    }
    save(KEYS.remoteDb, remote)
    mergedCache = null
    clearEventCache()
    const next: SyncMeta = { syncedAt: Date.now(), lastAttempt: Date.now(), dataVersion: remote.dataVersion, lastError: null, added, updated }
    save(KEYS.syncMeta, next)
    return { ok: true, added, updated, dataVersion: remote.dataVersion }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    meta.lastError = msg
    save(KEYS.syncMeta, meta)
    return { ok: false, added: 0, updated: 0, dataVersion: meta.dataVersion, error: msg }
  }
}

// =======================================================================================
// Algorithmic event engine
// =======================================================================================

export interface EngineContext {
  loc: ObsLocation
  tz: string
  bortle: number
  hour12: boolean
}

const yearCache = new Map<string, SkyEvent[]>()
export function clearEventCache(): void {
  yearCache.clear()
}

const ft = (ctx: EngineContext, t: number) => fmtTime(t, ctx.tz, ctx.hour12)

function altVerdict(alt: number, good = 15): Verdict {
  if (alt >= good) return 'Visible'
  if (alt > 0) return 'Low Horizon'
  return 'Below Horizon'
}

function lunarEclipses(ctx: EngineContext, obs: A.Observer, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  let e = A.SearchLunarEclipse(toTime(start))
  while (e.peak.date.getTime() < end) {
    const peak = e.peak.date.getTime()
    const kind = e.kind === A.EclipseKind.Total ? 'Total' : e.kind === A.EclipseKind.Partial ? 'Partial' : 'Penumbral'
    const altPeak = bodyPosition(A.Body.Moon, obs, peak).alt
    const half = (e.sd_partial > 0 ? e.sd_partial : e.sd_penum) * MIN
    const altA = bodyPosition(A.Body.Moon, obs, peak - half).alt
    const altB = bodyPosition(A.Body.Moon, obs, peak + half).alt
    let verdict: Verdict = altVerdict(altPeak)
    let detail = `Moon ${Math.round(altPeak)}° up at mid-eclipse (${ft(ctx, peak)})`
    if (altPeak <= 0 && (altA > 0 || altB > 0)) {
      verdict = 'Low Horizon'
      detail = altA > 0 ? 'Partly visible — the Moon sets during the eclipse' : 'Partly visible — the Moon rises already eclipsed'
    }
    const dur = e.sd_total > 0 ? `Totality lasts ${Math.round(e.sd_total * 2)} min. ` : e.sd_partial > 0 ? `Partial phase lasts ${Math.round(e.sd_partial * 2)} min. ` : ''
    out.push({
      id: `lunar-ecl-${peak}`,
      title: `${kind} Lunar Eclipse`,
      category: 'eclipse',
      time: peak,
      activeFrom: peak - e.sd_penum * MIN,
      activeTo: peak + e.sd_penum * MIN,
      description: `${dur}${kind === 'Total' ? 'The Moon turns coppery-red in Earth’s shadow — safe to watch with eyes, binoculars or a telescope.' : kind === 'Partial' ? 'A dark bite is taken out of the Moon by Earth’s umbral shadow.' : 'A subtle shading of the Moon in Earth’s outer (penumbral) shadow — hard to notice.'}`,
      verdict,
      verdictDetail: detail,
      source: 'computed',
      highlight: kind === 'Total',
    })
    e = A.NextLunarEclipse(e.peak)
  }
  return out
}

function solarEclipses(ctx: EngineContext, obs: A.Observer, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  const locals: A.LocalSolarEclipseInfo[] = []
  let le = A.SearchLocalSolarEclipse(toTime(start - 2 * DAY), obs)
  while (le.peak.time.date.getTime() < end + 2 * DAY) {
    locals.push(le)
    le = A.NextLocalSolarEclipse(le.peak.time, obs)
  }
  let g = A.SearchGlobalSolarEclipse(toTime(start))
  while (g.peak.date.getTime() < end) {
    const peak = g.peak.date.getTime()
    const kind = g.kind === A.EclipseKind.Total ? 'Total' : g.kind === A.EclipseKind.Annular ? 'Annular' : 'Partial'
    const where = g.latitude != null && g.longitude != null ? ` Greatest eclipse at ${Math.abs(g.latitude).toFixed(1)}°${g.latitude >= 0 ? 'N' : 'S'} ${Math.abs(g.longitude).toFixed(1)}°${g.longitude >= 0 ? 'E' : 'W'}.` : ''
    const local = locals.find((l) => Math.abs(l.peak.time.date.getTime() - peak) < 1.5 * DAY)
    let verdict: Verdict = 'Not Visible Here'
    let detail = `Not visible from ${ctx.loc.name}`
    if (local) {
      const lt = local.peak.time.date.getTime()
      const pct = Math.round(local.obscuration * 100)
      if (local.obscuration < 0.03) {
        verdict = 'Not Visible Here'
        detail = `Only a ~${Math.max(1, pct)}% graze of the Sun here — imperceptible`
      } else if (local.peak.altitude > 0) {
        verdict = local.peak.altitude >= 10 ? 'Visible' : 'Low Horizon'
        detail = `${local.kind === A.EclipseKind.Partial ? 'Partial' : local.kind === A.EclipseKind.Total ? 'TOTAL' : 'Annular'} here: ${pct}% of the Sun covered at ${ft(ctx, lt)} (Sun ${Math.round(local.peak.altitude)}° up)`
      } else if (local.partial_begin.altitude > 0 || local.partial_end.altitude > 0) {
        verdict = 'Low Horizon'
        detail = `Partly visible at ${local.partial_begin.altitude > 0 ? 'sunset' : 'sunrise'} (${pct}% max coverage)`
      } else {
        verdict = 'Below Horizon'
        detail = 'Happens while the Sun is below your horizon'
      }
    }
    out.push({
      id: `solar-ecl-${peak}`,
      title: `${kind} Solar Eclipse`,
      category: 'eclipse',
      time: peak,
      description: `${kind === 'Total' ? 'The Moon completely covers the Sun along a narrow path of totality.' : kind === 'Annular' ? 'A “ring of fire” eclipse along a narrow path.' : 'The Moon covers part of the Sun.'}${where} Never look at the Sun without certified ISO 12312-2 solar filters.`,
      verdict,
      verdictDetail: detail,
      source: 'computed',
      highlight: kind !== 'Partial' || verdict === 'Visible',
    })
    g = A.NextGlobalSolarEclipse(g.peak)
  }
  return out
}

function mercuryTransits(ctx: EngineContext, obs: A.Observer, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  let tr = A.SearchTransit(A.Body.Mercury, toTime(start))
  while (tr.peak.date.getTime() < end) {
    const peak = tr.peak.date.getTime()
    const s = tr.start.date.getTime()
    const f = tr.finish.date.getTime()
    const alts = [s, peak, f].map((t) => sunAltitude(obs, t))
    const verdict: Verdict = alts[1] > 10 ? 'Visible' : alts.some((a) => a > 0) ? 'Low Horizon' : 'Below Horizon'
    out.push({
      id: `transit-mercury-${peak}`,
      title: 'Transit of Mercury across the Sun',
      category: 'eclipse',
      time: peak,
      activeFrom: s,
      activeTo: f,
      description: `Mercury crosses the Sun’s face as a tiny black dot (${ft(ctx, s)}–${ft(ctx, f)}). Telescope with a certified solar filter required — never look at the Sun directly.`,
      verdict,
      verdictDetail: `Sun ${Math.round(alts[1])}° up at mid-transit`,
      source: 'computed',
      highlight: true,
    })
    tr = A.NextTransit(A.Body.Mercury, tr.finish)
  }
  return out
}

function oppositions(ctx: EngineContext, obs: A.Observer, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  for (const name of ['Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'] as PlanetName[]) {
    let t = A.SearchRelativeLongitude(BODY[name], 0, toTime(start))
    while (t.date.getTime() < end) {
      const at = t.date.getTime()
      const ha = A.SearchHourAngle(BODY[name], obs, 0, toTime(at - 12 * HOUR))
      const transitAlt = ha.hor.altitude
      const disk = planetDisk(name, at)
      out.push({
        id: `opp-${name}-${at}`,
        title: `${name} at Opposition`,
        category: 'conjunction',
        time: at,
        description: `${name} is opposite the Sun: up all night, highest around midnight, and at its brightest (mag ${disk.mag.toFixed(1)}, disk ${disk.diameter.toFixed(1)}″). ${name === 'Mars' ? 'Mars oppositions come only every ~26 months — the best time for surface detail.' : name === 'Jupiter' || name === 'Saturn' ? 'Prime season for telescope viewing.' : 'Use binoculars or a telescope with a finder chart.'}`,
        verdict: altVerdict(transitAlt, 25),
        verdictDetail: `Culminates ${Math.round(transitAlt)}° up at ${ft(ctx, ha.time.date.getTime())}`,
        source: 'computed',
        highlight: name === 'Mars' || name === 'Jupiter' || name === 'Saturn',
      })
      t = A.SearchRelativeLongitude(BODY[name], 0, toTime(at + 30 * DAY))
    }
  }
  return out
}

/** Altitude of a body at the best twilight moment (evening or morning) of the day containing t. */
function twilightAltitude(body: A.Body, obs: A.Observer, t: number, evening: boolean): { alt: number; at: number; az: number } {
  const ref = toTime(evening ? t - 12 * HOUR : t - 18 * HOUR)
  const ev = A.SearchRiseSet(A.Body.Sun, obs, evening ? -1 : +1, ref, 2)
  const at = ev ? ev.date.getTime() + (evening ? 40 : -40) * MIN : t
  const p = bodyPosition(body, obs, at)
  return { alt: p.alt, at, az: p.az }
}

function elongations(ctx: EngineContext, obs: A.Observer, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  for (const name of ['Mercury', 'Venus'] as PlanetName[]) {
    let e = A.SearchMaxElongation(BODY[name], toTime(start))
    while (e.time.date.getTime() < end) {
      const at = e.time.date.getTime()
      const evening = e.visibility === 'evening'
      const tw = twilightAltitude(BODY[name], obs, at, evening)
      const disk = planetDisk(name, at)
      out.push({
        id: `elong-${name}-${at}`,
        title: `${name} at Greatest ${evening ? 'Eastern' : 'Western'} Elongation`,
        category: 'conjunction',
        time: at,
        description: `${name} stands ${e.elongation.toFixed(1)}° from the Sun in the ${evening ? 'evening' : 'morning'} sky — ${name === 'Mercury' ? 'one of the few good chances to spot the elusive innermost planet' : 'a brilliant “evening/morning star”'} (mag ${disk.mag.toFixed(1)}, ${Math.round(disk.phase * 100)}% lit).`,
        verdict: altVerdict(tw.alt, 10),
        verdictDetail: `${Math.round(tw.alt)}° up in the ${fmtDirection(tw.az)} at ${ft(ctx, tw.at)}`,
        source: 'computed',
        highlight: name === 'Mercury' && tw.alt > 10,
      })
      e = A.SearchMaxElongation(BODY[name], toTime(at + 20 * DAY))
    }
  }
  return out
}

function goldenMin(f: (t: number) => number, a: number, b: number, iters = 40): number {
  const g = (Math.sqrt(5) - 1) / 2
  let c = b - g * (b - a)
  let d = a + g * (b - a)
  let fc = f(c)
  let fd = f(d)
  for (let i = 0; i < iters; i++) {
    if (fc < fd) {
      b = d
      d = c
      fd = fc
      c = b - g * (b - a)
      fc = f(c)
    } else {
      a = c
      c = d
      fc = fd
      d = a + g * (b - a)
      fd = f(d)
    }
  }
  return (a + b) / 2
}

const geo = (name: PlanetName | 'Moon', t: number) => (name === 'Moon' ? A.GeoMoon(toTime(t)) : A.GeoVector(BODY[name], toTime(t), true))
const sepAt = (a: PlanetName | 'Moon', b: PlanetName, t: number) => A.AngleBetween(geo(a, t), geo(b, t))

function bestViewing(names: (PlanetName | 'Moon')[], obs: A.Observer, t: number, ctx: EngineContext): { verdict: Verdict; detail: string } {
  const last = BODY[names[names.length - 1]]
  const times = [t, twilightAltitude(last, obs, t, true).at, twilightAltitude(last, obs, t + DAY, false).at, t - 6 * HOUR, t + 6 * HOUR]
  const cands = times
    .filter((at) => sunAltitude(obs, at) < -6)
    .map((at) => {
      const low = names.map((n) => bodyPosition(BODY[n], obs, at)).reduce((m, p) => (p.alt < m.alt ? p : m))
      return { at, alt: low.alt, az: low.az }
    })
  if (cands.length === 0) return { verdict: 'Below Horizon', detail: 'Too close to the Sun to observe' }
  const best = cands.reduce((m, c) => (c.alt > m.alt ? c : m))
  return {
    verdict: altVerdict(best.alt, 12),
    detail: best.alt > 0 ? `Best ~${ft(ctx, best.at)} on ${fmtDate(best.at, ctx.tz)}, ${Math.round(best.alt)}° up in the ${fmtDirection(best.az)}` : 'Below your horizon during darkness',
  }
}

/** Bright stars and clusters near the ecliptic that the Moon and planets regularly pass (J2000). */
const ECLIPTIC_TARGETS: { name: string; ra: number; dec: number; mag: number; cluster?: number }[] = [
  { name: 'Aldebaran', ra: 4.59867, dec: 16.5092, mag: 0.9 },
  { name: 'Regulus', ra: 10.13953, dec: 11.9672, mag: 1.4 },
  { name: 'Spica', ra: 13.41989, dec: -11.1614, mag: 1.0 },
  { name: 'Antares', ra: 16.49011, dec: -26.4319, mag: 1.0 },
  { name: 'the Pleiades', ra: 3.7914, dec: 24.105, mag: 1.6, cluster: 0.9 },
  { name: 'the Beehive Cluster', ra: 8.67, dec: 19.67, mag: 3.7, cluster: 0.8 },
]
const starVec = (ra: number, dec: number) => A.VectorFromSphere(new A.Spherical(dec, ra * 15, 1), toTime(Date.UTC(2000, 0, 1, 12)))

function conjunctions(ctx: EngineContext, obs: A.Observer, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  const planets = NAKED_EYE_PLANETS
  // Planet–planet: daily sampling, refine minima.
  const days: number[] = []
  for (let t = start - DAY; t <= end + DAY; t += DAY) days.push(t)
  const vecs = new Map<PlanetName, A.Vector[]>()
  for (const p of planets) vecs.set(p, days.map((t) => geo(p, t)))
  const sun = days.map((t) => A.GeoVector(A.Body.Sun, toTime(t), true))
  for (let i = 0; i < planets.length; i++) {
    for (let j = i + 1; j < planets.length; j++) {
      const a = planets[i]
      const b = planets[j]
      const va = vecs.get(a) as A.Vector[]
      const vb = vecs.get(b) as A.Vector[]
      const seps = days.map((_, k) => A.AngleBetween(va[k], vb[k]))
      for (let k = 1; k < days.length - 1; k++) {
        if (seps[k] <= seps[k - 1] && seps[k] < seps[k + 1] && seps[k] < 3.5) {
          const t = goldenMin((x) => sepAt(a, b, x), days[k - 1], days[k + 1])
          const sep = sepAt(a, b, t)
          if (sep >= 3 || t < start || t >= end) continue
          const elong = A.AngleBetween(sun[k], va[k])
          if (elong < 12) continue
          const v = bestViewing([a, b], obs, t, ctx)
          out.push({
            id: `conj-${a}-${b}-${Math.round(t / HOUR)}`,
            title: `${a}–${b} Conjunction (${sep.toFixed(sep < 1 ? 2 : 1)}°)`,
            category: 'conjunction',
            time: t,
            description: `${a} and ${b} appear ${sep < 1 ? 'extremely close — they share a telescope field' : 'close together'} (${sep.toFixed(2)}° apart). ${sep < 2 ? 'Both fit in one binocular field.' : 'A lovely naked-eye pairing.'} ${Math.round(elong)}° from the Sun.`,
            verdict: v.verdict,
            verdictDetail: v.detail,
            source: 'computed',
            highlight: sep < 1,
          })
        }
      }
    }
  }
  // Planet passing a bright ecliptic star or cluster.
  for (const p of planets) {
    const vp = vecs.get(p) as A.Vector[]
    for (const st of ECLIPTIC_TARGETS) {
      const sv = starVec(st.ra, st.dec)
      const limit = st.cluster ? 1.2 : p === 'Mercury' ? 1 : 1.5
      const seps = days.map((_, k) => A.AngleBetween(vp[k], sv))
      for (let k = 1; k < days.length - 1; k++) {
        if (!(seps[k] <= seps[k - 1] && seps[k] < seps[k + 1] && seps[k] < limit + 0.5)) continue
        const t = goldenMin((x) => A.AngleBetween(geo(p, x), sv), days[k - 1], days[k + 1], 30)
        const sep = A.AngleBetween(geo(p, t), sv)
        if (sep >= limit || t < start || t >= end) continue
        const elong = A.AngleFromSun(BODY[p], toTime(t))
        if (elong < 15) continue
        const v = bestViewing([p], obs, t, ctx)
        const inside = st.cluster && sep < st.cluster * 0.6
        out.push({
          id: `conj-${p}-${st.name.replace(/\W+/g, '')}-${Math.round(t / HOUR)}`,
          title: inside ? `${p} crosses ${st.name}` : `${p} near ${st.name.replace(/^the /, '')} (${sep.toFixed(1)}°)`,
          category: 'conjunction',
          time: t,
          description: st.cluster
            ? `${p} passes ${sep.toFixed(1)}° from the centre of ${st.name}${inside ? ', right among its stars' : ''}. Binoculars show the planet as a bright interloper in the cluster — a lovely sight and an easy photo.`
            : `${p} passes ${sep.toFixed(1)}° from ${st.name} (mag ${st.mag.toFixed(1)}). Compare their colours and brightness; ${sep < 0.6 ? 'they share a low-power telescope field' : 'both fit in a binocular field'}.`,
          verdict: v.verdict,
          verdictDetail: v.detail,
          source: 'computed',
          highlight: (sep < 0.5 && (p === 'Venus' || p === 'Jupiter' || p === 'Mars')) || !!inside,
        })
      }
    }
  }

  // Stationary points: where a planet's motion against the stars reverses (retrograde loops).
  for (const p of ['Venus', 'Mars', 'Jupiter', 'Saturn'] as PlanetName[]) {
    const vp = vecs.get(p) as A.Vector[]
    const lon = vp.map((v) => A.Ecliptic(v).elon)
    const rate = (k: number) => ((((lon[k + 1] - lon[k]) % 360) + 540) % 360) - 180
    for (let k = 1; k < days.length - 2; k++) {
      const r0 = rate(k - 1)
      const r1 = rate(k)
      if (Math.sign(r0) === Math.sign(r1) || r0 === 0) continue
      const turnsRetro = r0 > 0
      // Refine: bisect on the sign of the longitude rate.
      const rateAt = (t: number) => ((((A.Ecliptic(geo(p, t + 6 * HOUR)).elon - A.Ecliptic(geo(p, t - 6 * HOUR)).elon) % 360) + 540) % 360) - 180
      let a = days[k - 1]
      let b = days[k + 1]
      for (let i = 0; i < 24; i++) {
        const m = (a + b) / 2
        if (Math.sign(rateAt(m)) === Math.sign(r0)) a = m
        else b = m
      }
      const t = (a + b) / 2
      if (t < start || t >= end) continue
      const elong = A.AngleFromSun(BODY[p], toTime(t))
      const v = elong < 15 ? { verdict: 'Below Horizon' as Verdict, detail: 'Too close to the Sun to observe' } : bestViewing([p], obs, t, ctx)
      out.push({
        id: `station-${p}-${Math.round(t / DAY)}`,
        title: `${p} stationary — ${turnsRetro ? 'retrograde begins' : 'retrograde ends'}`,
        category: 'conjunction',
        time: t,
        description: turnsRetro
          ? `${p} stops its usual eastward drift against the stars and starts moving backwards (westward) as Earth ${p === 'Venus' ? 'and Venus line up' : 'catches up with it'}. Sketch or photograph its position against nearby stars each week to trace the retrograde loop.`
          : `${p} ends its retrograde loop and resumes its normal eastward motion against the stars. For a few days it barely moves — a good time to compare it with nearby stars.`,
        verdict: v.verdict,
        verdictDetail: v.detail,
        source: 'computed',
      })
    }
  }

  // Moon–planet: 3-hourly sampling against interpolated planet vectors.
  const step = 3 * HOUR
  const moonTimes: number[] = []
  for (let t = start - step; t <= end + step; t += step) moonTimes.push(t)
  const moonV = moonTimes.map((t) => A.GeoMoon(toTime(t)))
  for (const p of planets) {
    const vp = vecs.get(p) as A.Vector[]
    const pv = (t: number) => {
      const f = (t - days[0]) / DAY
      const k = Math.max(0, Math.min(days.length - 2, Math.floor(f)))
      const w = f - k
      const v1 = vp[k]
      const v2 = vp[k + 1]
      return new A.Vector(v1.x + (v2.x - v1.x) * w, v1.y + (v2.y - v1.y) * w, v1.z + (v2.z - v1.z) * w, v1.t)
    }
    const seps = moonTimes.map((t, k) => A.AngleBetween(moonV[k], pv(t)))
    for (let k = 1; k < moonTimes.length - 1; k++) {
      if (seps[k] <= seps[k - 1] && seps[k] < seps[k + 1] && seps[k] < 4) {
        const t = goldenMin((x) => sepAt('Moon', p, x), moonTimes[k - 1], moonTimes[k + 1], 30)
        const sep = sepAt('Moon', p, t)
        if (sep >= 3 || t < start || t >= end) continue
        const elong = A.AngleFromSun(BODY[p], toTime(t))
        if (elong < 15) continue
        const v = bestViewing(['Moon', p], obs, t, ctx)
        out.push({
          id: `conj-Moon-${p}-${Math.round(t / HOUR)}`,
          title: `Moon near ${p} (${sep.toFixed(1)}°)`,
          category: 'conjunction',
          time: t,
          description: `The ${Math.round(A.Illumination(A.Body.Moon, toTime(t)).phase_fraction * 100)}%-lit Moon passes ${sep.toFixed(1)}° from ${p}${sep < 0.6 ? ' — an occultation may be visible from parts of Earth' : ''}. A great photo opportunity with a wide lens or binoculars.`,
          verdict: v.verdict,
          verdictDetail: v.detail,
          source: 'computed',
          highlight: sep < 1 && (p === 'Venus' || p === 'Jupiter' || p === 'Saturn' || p === 'Mars'),
        })
      }
    }
  }

  // Moon passing bright ecliptic stars and clusters, worked out for this observer (the Moon's parallax
  // shifts it by up to a degree), including occultations with their disappearance/reappearance times.
  const moonAt = (t: number) => {
    // Quadratic interpolation of the 3-hourly geocentric Moon vectors (error ≪ 1″ of arc).
    const f = (t - moonTimes[0]) / step
    const k = Math.max(1, Math.min(moonTimes.length - 2, Math.round(f)))
    const u = f - k
    const [a, b, c] = [moonV[k - 1], moonV[k], moonV[k + 1]]
    const q = (x0: number, x1: number, x2: number) => x1 + u * ((x2 - x0) / 2) + u * u * ((x2 - 2 * x1 + x0) / 2)
    const time = toTime(t)
    const o = A.ObserverVector(time, obs, false)
    return new A.Vector(q(a.x, b.x, c.x) - o.x, q(a.y, b.y, c.y) - o.y, q(a.z, b.z, c.z) - o.z, time)
  }
  const KM_PER_AU = 1.495978707e8
  const moonRadiusDeg = (v: A.Vector) => Math.asin(1737.4 / (v.Length() * KM_PER_AU)) * R2D
  const moonAltAz = (t: number, v: A.Vector) => {
    const eq = A.EquatorFromVector(v)
    return altAz(eq.ra, eq.dec, ctx.loc.lat, lstHours(t, ctx.loc.lon))
  }
  for (const st of ECLIPTIC_TARGETS) {
    const sv = starVec(st.ra, st.dec)
    const geoSeps = moonTimes.map((_, k) => A.AngleBetween(moonV[k], sv))
    for (let k = 1; k < moonTimes.length - 1; k++) {
      // Parallax moves the Moon by ≤ 1°, so geocentric passes wider than this can't come close for anyone.
      if (!(geoSeps[k] <= geoSeps[k - 1] && geoSeps[k] < geoSeps[k + 1] && geoSeps[k] < (st.cluster ?? 0) + 2.6)) continue
      const sepAtT = (t: number) => A.AngleBetween(moonAt(t), sv)
      // The observer's minimum can be up to ~2 h from the geocentric one.
      const tMin = goldenMin(sepAtT, moonTimes[k] - 4 * HOUR, moonTimes[k] + 4 * HOUR, 32)
      if (tMin < start || tMin >= end) continue
      const vMin = moonAt(tMin)
      const minSep = A.AngleBetween(vMin, sv)
      const radius = moonRadiusDeg(vMin)
      const illum = Math.round(A.Illumination(A.Body.Moon, toTime(tMin)).phase_fraction * 100)
      const waxing = A.MoonPhase(toTime(tMin)) < 180
      const pretty = st.name.replace(/^the /, '')
      const occults = !st.cluster && minSep < radius
      if (occults) {
        // Disappearance and reappearance: where the separation crosses the Moon's radius.
        const cross = (a: number, b: number) => {
          for (let i = 0; i < 26; i++) {
            const m = (a + b) / 2
            if ((sepAtT(m) < radius) === (sepAtT(a) < radius)) a = m
            else b = m
          }
          return (a + b) / 2
        }
        const tIn = cross(tMin - 2 * HOUR, tMin)
        const tOut = cross(tMin, tMin + 2 * HOUR)
        const altIn = moonAltAz(tIn, moonAt(tIn))
        const altOut = moonAltAz(tOut, moonAt(tOut))
        if (altIn.alt < 2 && altOut.alt < 2) continue // happens while the Moon is down here
        const seenAt = altIn.alt >= 2 ? tIn : tOut
        const dark = sunAltitude(obs, seenAt) < -6
        const seenAlt = Math.max(altIn.alt, altOut.alt)
        const part = (label: string, t: number, alt: number) => (alt >= 2 ? `${label} ~${ft(ctx, t)} (${Math.round(alt)}° up)` : `${label} with the Moon below your horizon`)
        out.push({
          id: `occ-Moon-${pretty.replace(/\W+/g, '')}-${Math.round(tMin / HOUR)}`,
          title: `Moon occults ${pretty}`,
          category: 'conjunction',
          time: tMin,
          description: `The ${illum}%-lit Moon passes in front of ${st.name}, hiding it for ${Math.max(1, Math.round((tOut - tIn) / MIN))} minutes as seen from ${ctx.loc.name}. ${waxing ? 'It vanishes at the Moon’s dark edge — the star simply switches off.' : 'It reappears at the Moon’s dark edge — watch for it to pop back suddenly.'} Binoculars or a small telescope make the moment easy to catch.${dark ? '' : ' This happens in daylight or twilight, so you will need a telescope.'}`,
          verdict: seenAlt < 12 ? 'Low Horizon' : 'Visible',
          verdictDetail: `${part('Disappears', tIn, altIn.alt)} · ${part('reappears', tOut, altOut.alt)}${dark ? '' : ' · in daylight or twilight'}`,
          source: 'computed',
          highlight: true,
        })
        continue
      }
      // Close pass: the best moment you can actually see it (Moon up, Sun well down) within ±4 h.
      let best: { t: number; sep: number; alt: number; az: number } | null = null
      const limit = st.cluster ? st.cluster + 0.6 : 1.5
      if (minSep > limit) continue
      for (let t = tMin - 4 * HOUR; t <= tMin + 4 * HOUR; t += 20 * MIN) {
        const v = moonAt(t)
        const sep = A.AngleBetween(v, sv)
        if (sep > limit || (best && sep >= best.sep)) continue
        const h = moonAltAz(t, v)
        if (h.alt < 8 || sunAltitude(obs, t) > -8) continue
        best = { t, sep, alt: h.alt, az: h.az }
      }
      if (!best) continue
      const over = st.cluster && best.sep < st.cluster
      out.push({
        id: `conj-Moon-${pretty.replace(/\W+/g, '')}-${Math.round(tMin / HOUR)}`,
        title: over ? `Moon passes over ${st.name}` : `Moon near ${pretty} (${best.sep.toFixed(1)}°)`,
        category: 'conjunction',
        time: best.t,
        description: over
          ? `The ${illum}%-lit Moon drifts across ${st.name}, hiding some of its stars one by one. Watch with binoculars or a small telescope over an hour or two.`
          : `The ${illum}%-lit Moon sits ${best.sep.toFixed(1)}° from ${st.name}${minSep < radius + 0.5 ? ` — from parts of Earth it is an occultation` : ''}. A pretty naked-eye pairing and an easy wide-angle photo.`,
        verdict: altVerdict(best.alt, 15),
        verdictDetail: `Closest as seen from here around ${ft(ctx, best.t)}, ${Math.round(best.alt)}° up in the ${fmtDirection(best.az)}`,
        source: 'computed',
        highlight: !!over,
      })
    }
  }
  return out
}

function seasons(year: number, ctx: EngineContext): SkyEvent[] {
  const s = A.Seasons(year)
  const south = ctx.loc.lat < 0
  const items: [A.AstroTime, string, string][] = [
    [s.mar_equinox, 'March Equinox', `Day and night are nearly equal worldwide. ${south ? 'Autumn' : 'Spring'} begins in your hemisphere.`],
    [s.jun_solstice, 'June Solstice', `${south ? 'Longest night of the year — maximum dark hours.' : 'Shortest night of the year — astronomical darkness is brief at high latitudes.'}`],
    [s.sep_equinox, 'September Equinox', `${south ? 'Spring' : 'Autumn'} begins in your hemisphere; nights lengthen${south ? ' less' : ''}.`],
    [s.dec_solstice, 'December Solstice', `${south ? 'Shortest night of the year.' : 'Longest night of the year — maximum observing time.'}`],
  ]
  return items.map(([t, title, description]) => ({
    id: `season-${title}-${year}`,
    title,
    category: 'moon' as EventCategory,
    time: t.date.getTime(),
    description,
    verdict: null,
    source: 'computed' as const,
  }))
}

const FULL_MOON_NAMES = ['Wolf', 'Snow', 'Worm', 'Pink', 'Flower', 'Strawberry', 'Buck', 'Sturgeon', 'Corn', 'Hunter’s', 'Beaver', 'Cold']

function moonEvents(year: number, ctx: EngineContext, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  const sep = A.Seasons(year).sep_equinox.date.getTime()
  const fulls: number[] = []
  let t = A.SearchMoonPhase(180, toTime(start), 40)
  while (t && t.date.getTime() < end) {
    fulls.push(t.date.getTime())
    t = A.SearchMoonPhase(180, toTime(t.date.getTime() + 20 * DAY), 40)
  }
  const harvest = fulls.reduce((best, f) => (Math.abs(f - sep) < Math.abs(best - sep) ? f : best), fulls[0] ?? 0)
  fulls.forEach((f, i) => {
    const distKm = A.GeoMoon(toTime(f)).Length() * 149597870.7
    const month = zonedParts(f, ctx.tz).month
    const prevSameMonth = i > 0 && zonedParts(fulls[i - 1], ctx.tz).month === month
    const supermoon = distKm < 360000
    const micro = distKm > 405000
    const name = f === harvest ? 'Harvest' : FULL_MOON_NAMES[month - 1]
    out.push({
      id: `full-${f}`,
      title: `${supermoon ? 'Supermoon — ' : ''}${prevSameMonth ? 'Blue Moon — ' : ''}Full ${name} Moon`,
      category: 'moon',
      time: f,
      description: `${supermoon ? `The Moon is unusually close (${Math.round(distKm).toLocaleString()} km), appearing ~7% larger and ~15% brighter than average. ` : micro ? `A “micromoon” — near apogee (${Math.round(distKm).toLocaleString()} km). ` : ''}${prevSameMonth ? 'The second full Moon in a calendar month. ' : ''}Bright moonlight washes out faint deep-sky objects for several nights — a good time for planets, double stars and lunar rays.`,
      verdict: 'Visible',
      source: 'computed',
      highlight: supermoon || prevSameMonth,
    })
  })
  let n = A.SearchMoonPhase(0, toTime(start), 40)
  while (n && n.date.getTime() < end) {
    const at = n.date.getTime()
    out.push({
      id: `new-${at}`,
      title: 'New Moon — dark-sky window',
      category: 'moon',
      time: at,
      description: 'Moonless evenings for roughly a week around this date: the best time for galaxies, nebulae, the Milky Way and astrophotography.',
      verdict: null,
      source: 'computed',
    })
    n = A.SearchMoonPhase(0, toTime(at + 20 * DAY), 40)
  }
  return out
}

function meteorPeaks(year: number, ctx: EngineContext, obs: A.Observer): SkyEvent[] {
  const out: SkyEvent[] = []
  for (const sh of METEOR_SHOWERS) {
    const peak = showerPeakTime(sh, year)
    // Sample the 24 h around the peak at 30-min steps; keep fully dark instants.
    const samples: { t: number; radAlt: number; moonAlt: number; ill: number }[] = []
    for (let t = peak - 12 * HOUR; t <= peak + 12 * HOUR; t += 30 * MIN) {
      if (sunAltitude(obs, t) > -15) continue
      const r = altAz(sh.ra, sh.dec, ctx.loc.lat, lstHours(t, ctx.loc.lon))
      const m = bodyPosition(A.Body.Moon, obs, t)
      samples.push({ t, radAlt: r.alt, moonAlt: m.alt, ill: A.Illumination(A.Body.Moon, toTime(t)).phase_fraction })
    }
    // Activity windows that span New Year: the peak falls either in the opening December or the closing January.
    const peakMd = new Date(peak).toISOString().slice(5, 10)
    const [sy, ey] = sh.start <= sh.end ? [year, year] : peakMd >= sh.start ? [year, year + 1] : [year - 1, year]
    const activeFrom = Date.UTC(sy, Number(sh.start.slice(0, 2)) - 1, Number(sh.start.slice(3)))
    const activeTo = Date.UTC(ey, Number(sh.end.slice(0, 2)) - 1, Number(sh.end.slice(3)), 23, 59)
    let verdict: Verdict = 'Below Horizon'
    let detail = 'Radiant stays below your horizon during darkness'
    if (samples.length) {
      const best = samples.reduce((m, s) => (s.radAlt > m.radAlt ? s : m))
      const moonUp = samples.filter((s) => s.moonAlt > 0).length / samples.length
      const mi = moonInterference(best.ill, moonUp)
      const lm = nakedEyeLimit(ctx.bortle) - moonLimitPenalty(best.moonAlt, best.ill)
      const rate = best.radAlt > 0 ? (sh.zhr * Math.sin((best.radAlt * Math.PI) / 180)) / Math.pow(sh.r, 6.5 - lm) : 0
      if (best.radAlt <= 0) verdict = 'Below Horizon'
      else if (mi.rating === 'Poor') verdict = 'Moonlight Washout'
      else if (best.radAlt < 20) verdict = 'Low Horizon'
      else verdict = 'Visible'
      detail = `Moon: ${mi.rating} (${mi.text}) · ~${Math.max(0, Math.round(rate))}/h at ${ft(ctx, best.t)}, radiant ${Math.round(best.radAlt)}° up`
    }
    out.push({
      id: `meteor-${sh.id}-${year}`,
      title: sh.zhr < 10 ? `${sh.name} Peak (minor shower)` : `${sh.name} Meteor Shower Peak`,
      category: 'meteor',
      time: peak,
      activeFrom,
      activeTo,
      description: `ZHR up to ${sh.zhr}/h, ${sh.speed} km/s, parent ${sh.parent}. ${sh.notes}`,
      verdict,
      verdictDetail: detail,
      source: 'computed',
      highlight: sh.zhr >= 50 && verdict === 'Visible',
    })
  }
  return out
}

function deepSkySeasons(year: number, ctx: EngineContext, db: EventDb, obs: A.Observer): SkyEvent[] {
  const out: SkyEvent[] = []
  const start = Date.UTC(year, 0, 1)
  const days = Array.from({ length: 366 }, (_, i) => start + i * DAY)
  const sunRa = days.map((t) => A.Equator(A.Body.Sun, toTime(t), obs, true, false).ra)
  const precess = makePrecessor(start + 182 * DAY)
  for (const o of db.deepSky.filter((d) => d.showpiece >= 8)) {
    const eq = precess(o.ra, o.dec)
    const maxAlt = 90 - Math.abs(ctx.loc.lat - eq.dec)
    if (maxAlt < 5) continue
    const target = (eq.ra + 12) % 24
    let idx = -1
    for (let i = 1; i < days.length; i++) {
      const a = (((sunRa[i - 1] - target + 36) % 24) - 12)
      const b = (((sunRa[i] - target + 36) % 24) - 12)
      if (a < 0 && b >= 0) {
        idx = i
        break
      }
    }
    if (idx < 0) continue
    const at = days[idx] + 18 * HOUR
    const ill = A.Illumination(A.Body.Moon, toTime(at)).phase_fraction
    let verdict: Verdict = altVerdict(maxAlt, 25)
    let detail = `Culminates ${Math.round(maxAlt)}° up around local midnight`
    if (verdict === 'Visible' && ill > 0.75) {
      verdict = 'Moonlight Washout'
      detail += ` · Moon ${Math.round(ill * 100)}% — wait ~10 days for dark skies`
    }
    out.push({
      id: `dso-season-${o.id}-${year}`,
      title: `${o.id}${o.name !== o.id ? ` ${o.name}` : ''} at its best`,
      category: 'deepsky',
      time: at,
      description: `${o.type} in ${o.con} (mag ${o.mag}, ${o.size}) is opposite the Sun and highest at midnight — the start of its prime observing season.${o.hop ? ` ${o.hop}` : ''}`,
      verdict,
      verdictDetail: detail,
      source: 'computed',
    })
  }
  return out
}

const DB_CATEGORY: Record<string, EventCategory> = {
  comet: 'deepsky',
  deepsky: 'deepsky',
  mission: 'mission',
  eclipse: 'eclipse',
  meteor: 'meteor',
  conjunction: 'conjunction',
  moon: 'moon',
  season: 'moon',
  other: 'deepsky',
}

function databaseEvents(ctx: EngineContext, db: EventDb, obs: A.Observer, start: number, end: number): SkyEvent[] {
  const out: SkyEvent[] = []
  for (const e of db.events) {
    const t = Date.parse(e.date)
    if (!(t >= start && t < end)) continue
    let verdict: Verdict | null = e.category === 'mission' ? null : 'Check Finder Chart'
    let detail: string | undefined = e.category === 'mission' ? 'Follow online — not a naked-eye event' : undefined
    if (e.ra != null && e.dec != null) {
      const eq = makePrecessor(t)(e.ra, e.dec)
      const lat = ctx.loc.lat
      const maxAlt = 90 - Math.abs(lat - eq.dec)
      const sunRa = A.Equator(A.Body.Sun, toTime(t), obs, true, false).ra
      const hNight = altAz(eq.ra, eq.dec, lat, (sunRa + 12) % 24).alt
      const ill = A.Illumination(A.Body.Moon, toTime(t)).phase_fraction
      verdict = maxAlt < 0 ? 'Below Horizon' : hNight < 15 ? 'Low Horizon' : ill > 0.75 && (e.mag ?? 0) > 5 ? 'Moonlight Washout' : 'Visible'
      detail = `Up to ${Math.round(maxAlt)}° high from ${ctx.loc.name}`
    }
    out.push({
      id: `db-${e.id}`,
      title: e.title,
      category: DB_CATEGORY[e.category] ?? 'deepsky',
      time: t,
      activeTo: e.endDate ? Date.parse(e.endDate) : undefined,
      description: e.description,
      verdict,
      verdictDetail: detail,
      source: 'database',
      approximate: e.dateConfidence === 'approximate',
      link: e.link,
      highlight: e.mag != null && e.mag < 5,
    })
  }
  return out
}

/** All events (computed + database) whose main time falls in the given UTC year. */
export function eventsForYear(year: number, ctx: EngineContext, db: EventDb = getMergedDb()): SkyEvent[] {
  const key = `${year}|${ctx.loc.lat.toFixed(2)},${ctx.loc.lon.toFixed(2)}|${ctx.bortle}|${ctx.tz}|${ctx.hour12}|${db.dataVersion}|${db.events.length}|${db.deepSky.length}`
  const hit = yearCache.get(key)
  if (hit) return hit
  const obs = makeObserver(ctx.loc)
  const start = Date.UTC(year, 0, 1)
  const end = Date.UTC(year + 1, 0, 1)
  const all = [
    ...lunarEclipses(ctx, obs, start, end),
    ...solarEclipses(ctx, obs, start, end),
    ...mercuryTransits(ctx, obs, start, end),
    ...oppositions(ctx, obs, start, end),
    ...elongations(ctx, obs, start, end),
    ...conjunctions(ctx, obs, start, end),
    ...seasons(year, ctx),
    ...moonEvents(year, ctx, start, end),
    ...meteorPeaks(year, ctx, obs),
    ...deepSkySeasons(year, ctx, db, obs),
    ...databaseEvents(ctx, db, obs, start, end),
  ].sort((a, b) => a.time - b.time)
  yearCache.set(key, all)
  return all
}

/** Events overlapping [from, to), computed year by year (lazily cached). */
export function eventsForRange(from: number, to: number, ctx: EngineContext, db?: EventDb): SkyEvent[] {
  const y0 = new Date(from).getUTCFullYear()
  const y1 = new Date(to).getUTCFullYear()
  const out: SkyEvent[] = []
  for (let y = y0; y <= y1; y++) {
    for (const e of eventsForYear(y, ctx, db)) {
      const s = e.activeFrom ?? e.time
      const f = e.activeTo ?? e.time
      if (e.time >= from && e.time < to) out.push(e)
      // For short spans (the "Tonight" view) also include showers/eclipses that are active now.
      else if (to - from <= 2 * DAY && s < to && f >= from && (e.category === 'meteor' || e.category === 'eclipse')) out.push(e)
    }
  }
  return out.sort((a, b) => a.time - b.time)
}

/** Yield to the UI thread between heavy computations. */
export const idle = () => new Promise<void>((r) => setTimeout(r, 0))


const eclipseCache = new Map<string, SkyEvent[]>()

/** Eclipses + Mercury transits only — cheap enough to span 2027–2050 in one go. */
export function eclipseTimeline(fromYear: number, toYear: number, ctx: EngineContext): SkyEvent[] {
  const key = `${fromYear}-${toYear}|${ctx.loc.lat.toFixed(2)},${ctx.loc.lon.toFixed(2)}|${ctx.tz}|${ctx.hour12}`
  const hit = eclipseCache.get(key)
  if (hit) return hit
  const obs = makeObserver(ctx.loc)
  const start = Date.UTC(fromYear, 0, 1)
  const end = Date.UTC(toYear + 1, 0, 1)
  const out = [...lunarEclipses(ctx, obs, start, end), ...solarEclipses(ctx, obs, start, end), ...mercuryTransits(ctx, obs, start, end)].sort((a, b) => a.time - b.time)
  eclipseCache.set(key, out)
  return out
}
