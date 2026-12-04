import * as A from 'astronomy-engine'
import type { ObsLocation } from '../types'

export const D2R = Math.PI / 180
export const R2D = 180 / Math.PI
const SIDEREAL_RATIO = 1.00273790935
const HOUR = 3600000

export type PlanetName = 'Mercury' | 'Venus' | 'Mars' | 'Jupiter' | 'Saturn' | 'Uranus' | 'Neptune'
export const PLANETS: PlanetName[] = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']
export const NAKED_EYE_PLANETS: PlanetName[] = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']

export const BODY: Record<PlanetName | 'Moon' | 'Sun', A.Body> = {
  Mercury: A.Body.Mercury,
  Venus: A.Body.Venus,
  Mars: A.Body.Mars,
  Jupiter: A.Body.Jupiter,
  Saturn: A.Body.Saturn,
  Uranus: A.Body.Uranus,
  Neptune: A.Body.Neptune,
  Moon: A.Body.Moon,
  Sun: A.Body.Sun,
}

/** Equatorial angular diameter at 1 AU in arcseconds (for "disk size" notes). */
export const DIAMETER_AT_1AU: Record<PlanetName, number> = {
  Mercury: 6.74,
  Venus: 16.92,
  Mars: 9.36,
  Jupiter: 196.74,
  Saturn: 165.6,
  Uranus: 70.48,
  Neptune: 68.3,
}

export function makeObserver(loc: Pick<ObsLocation, 'lat' | 'lon' | 'elevation'>): A.Observer {
  return new A.Observer(loc.lat, loc.lon, loc.elevation ?? 0)
}

export const toTime = (ms: number) => A.MakeTime(new Date(ms))
const ms = (t: A.AstroTime | null | undefined) => (t ? t.date.getTime() : null)

export interface HorizontalPos {
  alt: number
  az: number
  /** Topocentric RA/Dec of date */
  ra: number
  dec: number
}

export function bodyPosition(body: A.Body, obs: A.Observer, at: number, refraction = true): HorizontalPos {
  const t = toTime(at)
  const eq = A.Equator(body, t, obs, true, true)
  const h = A.Horizon(t, obs, eq.ra, eq.dec, refraction ? 'normal' : undefined)
  return { alt: h.altitude, az: h.azimuth, ra: eq.ra, dec: eq.dec }
}

/** Geometric altitude of the Sun's centre (no refraction) — used for twilight thresholds. */
export function sunAltitude(obs: A.Observer, at: number): number {
  return bodyPosition(A.Body.Sun, obs, at, false).alt
}

export interface MoonState {
  illum: number
  phaseDeg: number
  waxing: boolean
  name: string
  ageDays: number
}

export function moonState(at: number): MoonState {
  const t = toTime(at)
  const phaseDeg = A.MoonPhase(t)
  const illum = A.Illumination(A.Body.Moon, t).phase_fraction
  return { illum, phaseDeg, waxing: phaseDeg < 180, name: moonPhaseName(phaseDeg), ageDays: (phaseDeg / 360) * 29.530589 }
}

export function moonPhaseName(phaseDeg: number): string {
  const p = ((phaseDeg % 360) + 360) % 360
  if (p < 6 || p >= 354) return 'New Moon'
  if (p < 84) return 'Waxing Crescent'
  if (p < 96) return 'First Quarter'
  if (p < 174) return 'Waxing Gibbous'
  if (p < 186) return 'Full Moon'
  if (p < 264) return 'Waning Gibbous'
  if (p < 276) return 'Last Quarter'
  return 'Waning Crescent'
}

/** Local apparent sidereal time in hours. */
export function lstHours(at: number, lon: number): number {
  const gst = A.SiderealTime(toTime(at))
  return (((gst + lon / 15) % 24) + 24) % 24
}

/** Bennett refraction (degrees) for an apparent altitude. */
export function refraction(alt: number): number {
  if (alt < -1.5) return 0
  return 1 / Math.tan((alt + 7.31 / (alt + 4.4)) * D2R) / 60
}

/** Fast horizontal coordinates for fixed (catalog) objects, RA/Dec of date. */
export function altAz(raH: number, decD: number, latD: number, lstH: number): { alt: number; az: number } {
  const H = (lstH - raH) * 15 * D2R
  const dec = decD * D2R
  const lat = latD * D2R
  const sinAlt = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(H)
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * R2D
  const y = -Math.cos(dec) * Math.sin(H)
  const x = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H)
  let az = Math.atan2(y, x) * R2D
  if (az < 0) az += 360
  return { alt: alt + refraction(alt), az }
}

/** Returns a function that precesses J2000 RA/Dec to the equator of date (one matrix per night). */
export function makePrecessor(at: number): (raH: number, decD: number) => { ra: number; dec: number } {
  const t = toTime(at)
  const rot = A.Rotation_EQJ_EQD(t)
  return (raH: number, decD: number) => {
    const v = A.VectorFromSphere(new A.Spherical(decD, raH * 15, 1), t)
    const r = A.RotateVector(rot, v)
    const eq = A.EquatorFromVector(r)
    return { ra: eq.ra, dec: eq.dec }
  }
}

/** Great-circle separation in degrees. */
export function angSep(ra1H: number, dec1D: number, ra2H: number, dec2D: number): number {
  const r1 = ra1H * 15 * D2R
  const r2 = ra2H * 15 * D2R
  const d1 = dec1D * D2R
  const d2 = dec2D * D2R
  const a = Math.sin((d2 - d1) / 2) ** 2 + Math.cos(d1) * Math.cos(d2) * Math.sin((r2 - r1) / 2) ** 2
  return 2 * Math.asin(Math.min(1, Math.sqrt(a))) * R2D
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
const POINT_NAMES: Record<string, string> = {
  N: 'north',
  NNE: 'north-north-east',
  NE: 'north-east',
  ENE: 'east-north-east',
  E: 'east',
  ESE: 'east-south-east',
  SE: 'south-east',
  SSE: 'south-south-east',
  S: 'south',
  SSW: 'south-south-west',
  SW: 'south-west',
  WSW: 'west-south-west',
  W: 'west',
  WNW: 'west-north-west',
  NW: 'north-west',
  NNW: 'north-north-west',
}

export function compass16(az: number): string {
  return POINTS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16]
}
export function compassWords(az: number): string {
  return POINT_NAMES[compass16(az)]
}
/** e.g. "ESE 118°" */
export function fmtDirection(az: number): string {
  return `${compass16(az)} ${Math.round(((az % 360) + 360) % 360)}°`
}

/** Hand measures at arm's length: fist ≈ 10°, three fingers ≈ 5°, thumb ≈ 2°, little finger ≈ 1°. */
export function handMeasure(deg: number): string {
  const d = Math.abs(deg)
  if (d < 1.5) return 'about one little-finger width'
  if (d < 3) return 'about a thumb width'
  if (d < 7) return 'about three fingers'
  const fists = Math.round(d / 5) / 2
  return fists === 1 ? 'about one fist' : `about ${fists} fists`
}

export interface NightTimes {
  noon: number
  sunset: number | null
  sunrise: number | null
  civilDusk: number | null
  civilDawn: number | null
  nauticalDusk: number | null
  nauticalDawn: number | null
  astroDusk: number | null
  astroDawn: number | null
}

/** Sun events for the night that starts on the local date whose noon is `noon`. */
export function nightTimes(obs: A.Observer, noon: number): NightTimes {
  const t = toTime(noon)
  const down = (alt: number) => ms(A.SearchAltitude(A.Body.Sun, obs, -1, t, 1, alt))
  const sunset = ms(A.SearchRiseSet(A.Body.Sun, obs, -1, t, 1))
  const civilDusk = down(-6)
  const nauticalDusk = down(-12)
  const astroDusk = down(-18)
  const upFrom = (alt: number, from: number | null) => {
    const start = toTime(from ?? noon)
    return ms(A.SearchAltitude(A.Body.Sun, obs, +1, start, from ? 1 : 1.2, alt))
  }
  const astroDawn = upFrom(-18, astroDusk)
  const nauticalDawn = upFrom(-12, nauticalDusk)
  const civilDawn = upFrom(-6, civilDusk)
  const sr = A.SearchRiseSet(A.Body.Sun, obs, +1, toTime(sunset ?? noon), 1.2)
  return {
    noon,
    sunset,
    sunrise: ms(sr),
    civilDusk,
    civilDawn,
    nauticalDusk,
    nauticalDawn,
    astroDusk,
    astroDawn: astroDawn && astroDusk && astroDawn > astroDusk ? astroDawn : null,
  }
}

export interface RiseTransitSet {
  rise: number | null
  transit: number | null
  set: number | null
  transitAlt: number
  status: 'normal' | 'circumpolar' | 'never'
}

/** Rise / transit / set of a solar-system body within the 24 h after local noon. */
export function bodyRiseTransitSet(body: A.Body, obs: A.Observer, noon: number): RiseTransitSet {
  const t = toTime(noon)
  const rise = ms(A.SearchRiseSet(body, obs, +1, t, 1))
  const set = ms(A.SearchRiseSet(body, obs, -1, t, 1))
  const ha = A.SearchHourAngle(body, obs, 0, t)
  const transit = ha.time.date.getTime()
  const transitAlt = ha.hor.altitude
  let status: RiseTransitSet['status'] = 'normal'
  if (rise == null && set == null) status = transitAlt > 0 ? 'circumpolar' : 'never'
  return { rise, transit: transit - noon < 24 * HOUR ? transit : null, set, transitAlt, status }
}

/** Analytic rise / transit / set for a fixed object (RA/Dec of date), within the 24 h after `noon`. */
export function fixedRiseTransitSet(raH: number, decD: number, lat: number, lon: number, noon: number): RiseTransitSet {
  const lst0 = lstHours(noon, lon)
  const dh = (((raH - lst0) % 24) + 24) % 24
  const transit = noon + (dh / SIDEREAL_RATIO) * HOUR
  const transitAlt = 90 - Math.abs(lat - decD)
  const h0 = -0.5667 * D2R
  const cosH = (Math.sin(h0) - Math.sin(lat * D2R) * Math.sin(decD * D2R)) / (Math.cos(lat * D2R) * Math.cos(decD * D2R))
  if (cosH < -1) return { rise: null, transit, set: null, transitAlt, status: 'circumpolar' }
  if (cosH > 1) return { rise: null, transit, set: null, transitAlt, status: 'never' }
  const H = (Math.acos(cosH) * R2D) / 15 / SIDEREAL_RATIO
  const day = 24 / SIDEREAL_RATIO
  let rise = transit - H * HOUR
  let set = transit + H * HOUR
  if (rise < noon) rise += day * HOUR
  if (set - noon > day * HOUR) set -= day * HOUR
  return { rise, transit, set, transitAlt, status: 'normal' }
}

/** Maximum altitude an object at declination `dec` ever reaches from latitude `lat`. */
export function maxAltitude(decD: number, lat: number): number {
  return 90 - Math.abs(lat - decD)
}

/** Air-mass (Kasten–Young) for an altitude in degrees. */
export function airmass(alt: number): number {
  if (alt <= 0) return 40
  return 1 / (Math.sin(alt * D2R) + 0.50572 * Math.pow(alt + 6.07995, -1.6364))
}

export function planetDisk(name: PlanetName, at: number): { mag: number; diameter: number; phase: number; ringTilt: number | null; distAu: number } {
  const ill = A.Illumination(BODY[name], toTime(at))
  return {
    mag: ill.mag,
    diameter: DIAMETER_AT_1AU[name] / ill.geo_dist,
    phase: ill.phase_fraction,
    ringTilt: name === 'Saturn' ? (ill.ring_tilt ?? null) : null,
    distAu: ill.geo_dist,
  }
}

/** Elongation of a body from the Sun in degrees. */
export function sunElongation(body: A.Body, at: number): number {
  return A.AngleFromSun(body, toTime(at))
}
