/**
 * 14-day nightly observing forecast.
 *
 *  1. Fetches hourly cloud cover, visibility, humidity, dew point, temperature and wind for
 *     14 days from Open-Meteo (free, no key) and caches it in localStorage for offline use.
 *  2. For each night, samples every 20 minutes between sunset and sunrise, combining the
 *     weather with the Moon's altitude/illumination (astronomy-engine) and the site's Bortle
 *     class into an hourly score, then derives the Observing Score (0–100), the best
 *     stargazing window and dew / wind alerts.
 */
import * as A from 'astronomy-engine'
import type { Alert, NightForecast, NightSample, ObsLocation, ScoreLabel, TimeWindow, WeatherPoint } from '../types'
import { bodyPosition, makeObserver, moonState, nightTimes, sunAltitude, toTime } from '../lib/astro'
import { getJson, isOnline } from '../lib/http'
import { KEYS, load, save } from '../lib/storage'
import { addDaysToKey, keyNoon } from '../lib/time'

const MIN = 60000
const HOUR = 60 * MIN
const STEP = 20 * MIN
const FRESH_MS = 60 * MIN

export interface WeatherData {
  fetchedAt: number
  lat: number
  lon: number
  timezone: string
  elevation?: number
  time: number[]
  cloud: (number | null)[]
  visibility: (number | null)[]
  humidity: (number | null)[]
  dew: (number | null)[]
  temp: (number | null)[]
  wind: (number | null)[]
}

export interface WeatherResult {
  data: WeatherData | null
  source: 'network' | 'cache' | 'none'
  error?: string
}

interface OpenMeteoResponse {
  latitude: number
  longitude: number
  elevation?: number
  timezone: string
  utc_offset_seconds: number
  error?: boolean
  reason?: string
  hourly: {
    time: number[]
    cloud_cover: (number | null)[]
    visibility?: (number | null)[]
    relative_humidity_2m: (number | null)[]
    dew_point_2m: (number | null)[]
    temperature_2m: (number | null)[]
    wind_speed_10m: (number | null)[]
  }
}

export function buildForecastUrl(lat: number, lon: number): string {
  return (
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    '&hourly=cloud_cover,visibility,relative_humidity_2m,dew_point_2m,temperature_2m,wind_speed_10m' +
    '&forecast_days=14&timezone=auto&timeformat=unixtime'
  )
}

const cacheKey = (lat: number, lon: number) => `${KEYS.weatherPrefix}${lat.toFixed(2)},${lon.toFixed(2)}`

export function getCachedWeather(loc: Pick<ObsLocation, 'lat' | 'lon'>): WeatherData | null {
  const w = load<WeatherData | null>(cacheKey(loc.lat, loc.lon), null)
  if (!w || !Array.isArray(w.time) || w.time.length === 0) return null
  // Useless once the whole forecast lies in the past.
  if (w.time[w.time.length - 1] < Date.now() - 12 * HOUR) return null
  return w
}

export async function fetchWeather(loc: Pick<ObsLocation, 'lat' | 'lon'>, force = false): Promise<WeatherResult> {
  const cached = getCachedWeather(loc)
  if (!force && cached && Date.now() - cached.fetchedAt < FRESH_MS) return { data: cached, source: 'cache' }
  if (!isOnline()) return { data: cached, source: cached ? 'cache' : 'none', error: 'Offline — using cached forecast' }
  try {
    const r = await getJson<OpenMeteoResponse>(buildForecastUrl(loc.lat, loc.lon), 20000, false)
    if (r.error || !r.hourly?.time) throw new Error(r.reason || 'Bad forecast response')
    const h = r.hourly
    const n = h.time.length
    const col = (arr: (number | null)[] | undefined) => (arr && arr.length === n ? arr : new Array<number | null>(n).fill(null))
    const data: WeatherData = {
      fetchedAt: Date.now(),
      lat: loc.lat,
      lon: loc.lon,
      timezone: r.timezone,
      elevation: r.elevation,
      time: h.time.map((s) => s * 1000),
      cloud: col(h.cloud_cover),
      visibility: col(h.visibility),
      humidity: col(h.relative_humidity_2m),
      dew: col(h.dew_point_2m),
      temp: col(h.temperature_2m),
      wind: col(h.wind_speed_10m),
    }
    save(cacheKey(loc.lat, loc.lon), data)
    return { data, source: 'network' }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { data: cached, source: cached ? 'cache' : 'none', error: `Forecast fetch failed (${msg})` }
  }
}

const EMPTY: WeatherPoint = { cloud: null, visibility: null, humidity: null, dew: null, temp: null, wind: null }

/** Linear interpolation of the hourly series at instant t. */
export function weatherAt(w: WeatherData | null, t: number): WeatherPoint {
  if (!w) return EMPTY
  const times = w.time
  if (t < times[0] - HOUR || t > times[times.length - 1] + HOUR) return EMPTY
  let lo = 0
  let hi = times.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= t) lo = mid
    else hi = mid
  }
  const span = times[hi] - times[lo] || 1
  const f = Math.max(0, Math.min(1, (t - times[lo]) / span))
  const lerp = (arr: (number | null)[]) => {
    const a = arr[lo]
    const b = arr[hi]
    if (a == null && b == null) return null
    if (a == null) return b
    if (b == null) return a
    return a + (b - a) * f
  }
  return {
    cloud: lerp(w.cloud),
    visibility: lerp(w.visibility),
    humidity: lerp(w.humidity),
    dew: lerp(w.dew),
    temp: lerp(w.temp),
    wind: lerp(w.wind),
  }
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v))

/**
 * Score for one instant (0–100). Weights: clouds 38 %, Moon 22 %, Bortle 18 %,
 * transparency 14 %, wind 8 % — then gated by the clear fraction so an overcast sky can
 * never score well however dark it is.
 */
export function instantScore(w: WeatherPoint, moonAlt: number, moonIllum: number, bortle: number): number {
  const cloud = w.cloud
  const cloudScore = cloud == null ? 65 : 100 * Math.pow(1 - clamp(cloud) / 100, 1.4)
  const moonPenalty = moonAlt <= 0 ? 0 : Math.pow(moonIllum, 0.9) * (0.35 + 0.65 * Math.min(1, Math.sin((moonAlt * Math.PI) / 180) * 1.6))
  const moonScore = 100 * (1 - moonPenalty)
  const bortleScore = (100 * (9 - clamp(bortle, 1, 9))) / 8
  const hum = w.humidity ?? 60
  const humScore = hum <= 60 ? 100 : clamp(100 - (hum - 60) * 2.2)
  const visScore = w.visibility == null ? 85 : clamp(((w.visibility / 1000 - 5) / 20) * 100)
  const spread = w.temp != null && w.dew != null ? w.temp - w.dew : 6
  const dewHaze = spread < 2 ? 0.75 : 1
  const transparency = (0.6 * humScore + 0.4 * visScore) * dewHaze
  const wind = w.wind
  const windScore = wind == null ? 85 : wind <= 10 ? 100 : clamp(100 - (wind - 10) * (100 / 30))
  const base = 0.38 * cloudScore + 0.22 * moonScore + 0.18 * bortleScore + 0.14 * transparency + 0.08 * windScore
  const gate = cloud == null ? 0.85 : 0.3 + 0.7 * (1 - clamp(cloud) / 100)
  return clamp(base * gate)
}

export function scoreLabel(score: number): ScoreLabel {
  if (score >= 85) return 'Prime'
  if (score >= 65) return 'Good'
  if (score >= 40) return 'Fair'
  return 'Poor'
}

function findBestWindow(samples: NightSample[]): TimeWindow | null {
  const dark = samples.filter((s) => s.dark)
  if (dark.length === 0) return null
  let peakIdx = 0
  dark.forEach((s, i) => {
    if (s.score > dark[peakIdx].score) peakIdx = i
  })
  const peak = dark[peakIdx].score
  const threshold = Math.max(40, peak - 12)
  const marginal = peak < 40
  const thr = marginal ? peak - 5 : threshold
  let a = peakIdx
  let b = peakIdx
  while (a > 0 && dark[a - 1].score >= thr && dark[a].t - dark[a - 1].t <= STEP * 1.5) a--
  while (b < dark.length - 1 && dark[b + 1].score >= thr && dark[b + 1].t - dark[b].t <= STEP * 1.5) b++
  const run = dark.slice(a, b + 1)
  const avg = run.reduce((s, x) => s + x.score, 0) / run.length
  return {
    start: run[0].t,
    end: run[run.length - 1].t + (b === dark.length - 1 ? 0 : STEP),
    avg: Math.round(avg),
    peak: Math.round(peak),
    marginal,
  }
}

function buildAlerts(samples: NightSample[], hasWeather: boolean): Alert[] {
  const alerts: Alert[] = []
  if (!hasWeather) {
    alerts.push({
      level: 'info',
      kind: 'data',
      title: 'No cloud forecast for this night',
      detail: 'Score uses Moon, darkness and Bortle class only. Connect to the internet to refresh the 14-day forecast.',
    })
    return alerts
  }
  const ws = samples.filter((s) => s.cloud != null)
  const spreads = ws.filter((s) => s.temp != null && s.dew != null).map((s) => (s.temp as number) - (s.dew as number))
  const winds = ws.map((s) => s.wind).filter((v): v is number => v != null)
  const hums = ws.map((s) => s.humidity).filter((v): v is number => v != null)
  const temps = ws.map((s) => s.temp).filter((v): v is number => v != null)
  const minSpread = spreads.length ? Math.min(...spreads) : null
  const maxWind = winds.length ? Math.max(...winds) : null
  const maxHum = hums.length ? Math.max(...hums) : null
  const minTemp = temps.length ? Math.min(...temps) : null
  const minT = ws.find((s) => s.temp != null && s.dew != null && (s.temp as number) - (s.dew as number) === minSpread)
  let concern = false
  if (minSpread != null && minSpread <= 2) {
    concern = true
    alerts.push({
      level: 'critical',
      kind: 'dew',
      title: 'High dew risk',
      detail: `Temperature ${minT?.temp?.toFixed(0)}°C is within ${minSpread.toFixed(1)}°C of the dew point (${minT?.dew?.toFixed(0)}°C). Optics will fog — use a dew shield or heater and keep caps on until needed.`,
    })
  } else if (minSpread != null && minSpread <= 4) {
    concern = true
    alerts.push({
      level: 'warning',
      kind: 'dew',
      title: 'Dew likely later',
      detail: `Temperature drops to within ${minSpread.toFixed(1)}°C of the dew point. Bring a dew shield and check eyepieces and finder regularly.`,
    })
  }
  if (maxWind != null && maxWind >= 30) {
    concern = true
    alerts.push({
      level: 'critical',
      kind: 'wind',
      title: `Strong wind ${Math.round(maxWind)} km/h`,
      detail: 'Above steady-viewing limits: telescope images will shake. Stick to binoculars or low power and shelter behind a wall or car.',
    })
  } else if (maxWind != null && maxWind >= 18) {
    concern = true
    alerts.push({
      level: 'warning',
      kind: 'wind',
      title: `Breezy ${Math.round(maxWind)} km/h`,
      detail: 'Expect shake at high magnification. Lower the tripod, hang a weight from it and use lower power.',
    })
  }
  if (maxHum != null && maxHum >= 90) {
    alerts.push({
      level: 'warning',
      kind: 'humidity',
      title: `Very humid (${Math.round(maxHum)}%)`,
      detail: 'Haze lowers transparency — faint galaxies and nebulae suffer most; clusters and planets are fine.',
    })
  }
  if (minTemp != null && minTemp <= 5) {
    alerts.push({
      level: 'info',
      kind: 'cold',
      title: `Cold night (${Math.round(minTemp)}°C)`,
      detail: 'Dress in layers, keep spare batteries warm in an inside pocket.',
    })
  }
  if (!concern) {
    alerts.unshift({
      level: 'info',
      kind: 'ok',
      title: 'Dew & wind OK',
      detail: `Dew-point spread stays ≥ ${minSpread?.toFixed(1) ?? '—'}°C and wind ≤ ${maxWind != null ? Math.round(maxWind) : '—'} km/h — steady, dry viewing expected.`,
    })
  }
  return alerts
}

/** Full forecast for one night (the night beginning on local date `key`). */
export function computeNight(loc: ObsLocation, tz: string, key: string, weather: WeatherData | null, bortle: number): NightForecast {
  const obs = makeObserver(loc)
  const noon = keyNoon(key, tz)
  const nt = nightTimes(obs, noon)
  const sunset = nt.sunset ?? noon + 6 * HOUR
  const sunrise = nt.sunrise ?? noon + 18 * HOUR
  let darkStart: number
  let darkEnd: number
  let darkKind: NightForecast['darkKind']
  if (nt.astroDusk && nt.astroDawn) {
    darkStart = nt.astroDusk
    darkEnd = nt.astroDawn
    darkKind = 'astronomical'
  } else if (nt.nauticalDusk && nt.nauticalDawn) {
    darkStart = nt.nauticalDusk
    darkEnd = nt.nauticalDawn
    darkKind = 'nautical'
  } else {
    const mid = (sunset + sunrise) / 2
    darkStart = mid - 2 * HOUR
    darkEnd = mid + 2 * HOUR
    darkKind = 'twilight'
  }
  const moon = moonState((darkStart + darkEnd) / 2)
  const samples: NightSample[] = []
  for (let t = sunset; t <= sunrise; t += STEP) {
    const m = bodyPosition(A.Body.Moon, obs, t)
    const w = weatherAt(weather, t)
    const dark = t >= darkStart - 1000 && t <= darkEnd + 1000
    const sAlt = dark ? -20 : sunAltitude(obs, t)
    samples.push({ t, dark, sunAlt: sAlt, moonAlt: m.alt, moonIllum: moon.illum, score: Math.round(instantScore(w, m.alt, moon.illum, bortle)), ...w })
  }
  const dark = samples.filter((s) => s.dark)
  const pool = dark.length ? dark : samples
  const mean = pool.reduce((s, x) => s + x.score, 0) / Math.max(1, pool.length)
  const win = Math.min(6, pool.length)
  let best = 0
  for (let i = 0; i + win <= pool.length; i++) {
    const avg = pool.slice(i, i + win).reduce((s, x) => s + x.score, 0) / win
    best = Math.max(best, avg)
  }
  let score = 0.5 * best + 0.5 * mean
  if (darkKind === 'nautical') score *= 0.9
  if (darkKind === 'twilight') score *= 0.75
  score = Math.round(clamp(score))
  const withCloud = pool.filter((s) => s.cloud != null)
  const hasWeather = withCloud.length >= pool.length * 0.5 && withCloud.length > 0
  const cloudAvg = hasWeather ? Math.round(withCloud.reduce((s, x) => s + (x.cloud as number), 0) / withCloud.length) : null
  const bestWindow = findBestWindow(samples)
  const windowSamples = bestWindow ? dark.filter((s) => s.t >= bestWindow.start && s.t <= bestWindow.end) : dark
  const t0 = toTime(noon)
  const mr = A.SearchRiseSet(A.Body.Moon, obs, +1, t0, 1)
  const mset = A.SearchRiseSet(A.Body.Moon, obs, -1, t0, 1)
  return {
    key,
    sunset: nt.sunset,
    sunrise: nt.sunrise,
    dusk: nt.astroDusk,
    dawn: nt.astroDawn,
    darkStart,
    darkEnd,
    darkKind,
    darkHours: (darkEnd - darkStart) / HOUR,
    moonFreeDarkHours: (dark.filter((s) => s.moonAlt < 0).length * STEP) / HOUR,
    score,
    label: scoreLabel(score),
    cloudAvg,
    moonIllum: moon.illum,
    moonPhaseDeg: moon.phaseDeg,
    moonrise: mr ? mr.date.getTime() : null,
    moonset: mset ? mset.date.getTime() : null,
    bestWindow,
    samples,
    alerts: buildAlerts(windowSamples.length ? windowSamples : dark, hasWeather),
    hasWeather,
  }
}

/** Forecast for `days` consecutive nights starting at `startKey`. */
export function computeForecast(loc: ObsLocation, tz: string, startKey: string, days: number, weather: WeatherData | null, bortle: number): NightForecast[] {
  const out: NightForecast[] = []
  for (let i = 0; i < days; i++) out.push(computeNight(loc, tz, addDaysToKey(startKey, i), weather, bortle))
  return out
}

// ---------------------------------------------------------------------------------------
// Clear-sky history (for the "clear-sky hit rate" statistic on the Progress tab)

export interface HistoryEntry {
  score: number
  at: number
  location: string
}

export function recordNightScore(key: string, score: number, location: string): void {
  const hist = load<Record<string, HistoryEntry>>(KEYS.history, {})
  hist[key] = { score, at: Date.now(), location }
  const keys = Object.keys(hist).sort()
  while (keys.length > 730) delete hist[keys.shift() as string]
  save(KEYS.history, hist)
}

export function loadHistory(): Record<string, HistoryEntry> {
  return load<Record<string, HistoryEntry>>(KEYS.history, {})
}
