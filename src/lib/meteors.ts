import * as A from 'astronomy-engine'
import { METEOR_SHOWERS, type MeteorShower } from '../data/meteorShowers'
import { altAz, lstHours, makeObserver, bodyPosition } from './astro'
import type { ObsLocation } from '../types'

const DAY = 86400000
const peakCache = new Map<string, number>()

/** Exact peak instant of a shower in a given year (solar longitude search). */
export function showerPeakTime(shower: MeteorShower, year: number): number {
  const k = `${shower.id}-${year}`
  const hit = peakCache.get(k)
  if (hit != null) return hit
  // IMO solar longitudes are J2000; astronomy-engine searches the true equinox of date.
  const lonOfDate = shower.peakSolarLon + 1.3969713 * ((year - 2000) / 100)
  const doy = (((lonOfDate - 280 + 360) % 360) / 0.985647) + 1
  const approx = Date.UTC(year, 0, 1) + (doy - 1) * DAY
  const found = A.SearchSunLongitude(lonOfDate % 360, A.MakeTime(new Date(approx - 12 * DAY)), 24)
  const t = found ? found.date.getTime() : approx
  peakCache.set(k, t)
  return t
}

function mmdd(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

export function isShowerActive(shower: MeteorShower, at: number): boolean {
  const md = mmdd(at)
  return shower.start <= shower.end ? md >= shower.start && md <= shower.end : md >= shower.start || md <= shower.end
}

/** Nearest peak (previous, this or next year) to an instant. */
export function nearestPeak(shower: MeteorShower, at: number): number {
  const y = new Date(at).getUTCFullYear()
  const cands = [y - 1, y, y + 1].map((yy) => showerPeakTime(shower, yy))
  return cands.reduce((best, t) => (Math.abs(t - at) < Math.abs(best - at) ? t : best))
}

export function activeShowers(at: number): MeteorShower[] {
  return METEOR_SHOWERS.filter((s) => isShowerActive(s, at))
}

/** Bortle → naked-eye limiting magnitude at the zenith. */
const NELM = [7.6, 7.1, 6.6, 6.1, 5.6, 5.1, 4.6, 4.1, 3.8]
export function nakedEyeLimit(bortle: number): number {
  return NELM[Math.max(1, Math.min(9, Math.round(bortle))) - 1]
}

/** Magnitudes of sky-brightness lost to moonlight. */
export function moonLimitPenalty(moonAlt: number, illum: number): number {
  if (moonAlt <= 0) return 0
  return 1.6 * illum * Math.min(1, Math.sin((moonAlt * Math.PI) / 180) * 1.5 + 0.2)
}

export interface ShowerRate {
  t: number
  rate: number
  radiantAlt: number
  radiantAz: number
}

/** Expected visible meteors/hour: HR = ZHR · sin(h_rad) / r^(6.5 − LM). */
export function showerRates(shower: MeteorShower, loc: ObsLocation, bortle: number, times: number[]): { peak: number; deltaDays: number; zhrNow: number; rates: ShowerRate[] } {
  const obs = makeObserver(loc)
  const mid = times[Math.floor(times.length / 2)] ?? Date.now()
  const peak = nearestPeak(shower, mid)
  const deltaDays = (mid - peak) / DAY
  const zhrNow = shower.zhr * Math.exp(-Math.abs(deltaDays) / shower.width)
  const lm0 = nakedEyeLimit(bortle)
  const rates = times.map((t) => {
    const h = altAz(shower.ra, shower.dec, loc.lat, lstHours(t, loc.lon))
    const m = bodyPosition(A.Body.Moon, obs, t)
    const ill = A.Illumination(A.Body.Moon, A.MakeTime(new Date(t))).phase_fraction
    const lm = lm0 - moonLimitPenalty(m.alt, ill)
    const rate = h.alt > 0 ? (zhrNow * Math.sin((h.alt * Math.PI) / 180)) / Math.pow(shower.r, 6.5 - lm) : 0
    return { t, rate, radiantAlt: h.alt, radiantAz: h.az }
  })
  return { peak, deltaDays, zhrNow, rates }
}

/** Moon interference rating for a shower peak night. */
export function moonInterference(illum: number, moonUpFraction: number): { rating: 'Excellent' | 'Good' | 'Fair' | 'Poor'; text: string } {
  const impact = illum * moonUpFraction
  if (impact < 0.12) return { rating: 'Excellent', text: 'Moon out of the way — dark skies' }
  if (impact < 0.3) return { rating: 'Good', text: 'Minor moonlight' }
  if (impact < 0.55) return { rating: 'Fair', text: 'Moonlight hides fainter meteors' }
  return { rating: 'Poor', text: 'Bright Moon washes out most meteors' }
}
