export type Gear = 'naked' | 'binoculars' | 'telescope'

export interface ObsLocation {
  id: string
  name: string
  lat: number
  lon: number
  elevation?: number
  /** Default Bortle class for this site (1–9) */
  bortle: number
  /** IANA time zone; filled in from Open-Meteo when unknown */
  tz?: string
  kind: 'preset' | 'custom' | 'gps'
}

export type ScoreLabel = 'Prime' | 'Good' | 'Fair' | 'Poor'

export interface WeatherPoint {
  cloud: number | null
  visibility: number | null
  humidity: number | null
  dew: number | null
  temp: number | null
  wind: number | null
}

export interface NightSample extends WeatherPoint {
  t: number
  /** true when the Sun is below the darkness threshold used for scoring */
  dark: boolean
  sunAlt: number
  moonAlt: number
  moonIllum: number
  score: number
}

export interface Alert {
  level: 'info' | 'warning' | 'critical'
  kind: 'dew' | 'wind' | 'humidity' | 'cold' | 'ok' | 'data'
  title: string
  detail: string
}

export interface TimeWindow {
  start: number
  end: number
  avg: number
  peak: number
  marginal: boolean
}

export interface NightForecast {
  key: string
  sunset: number | null
  sunrise: number | null
  dusk: number | null
  dawn: number | null
  /** Start/end of the window used for scoring (astronomical darkness, or nautical fallback) */
  darkStart: number
  darkEnd: number
  darkKind: 'astronomical' | 'nautical' | 'twilight'
  darkHours: number
  moonFreeDarkHours: number
  score: number
  label: ScoreLabel
  cloudAvg: number | null
  moonIllum: number
  moonPhaseDeg: number
  moonrise: number | null
  moonset: number | null
  bestWindow: TimeWindow | null
  samples: NightSample[]
  alerts: Alert[]
  hasWeather: boolean
}

export interface DeepSkyObject {
  id: string
  name: string
  type: string
  con: string
  /** J2000 right ascension, decimal hours */
  ra: number
  /** J2000 declination, decimal degrees */
  dec: number
  mag: number
  sizeArcmin: number
  size: string
  showpiece: number
  gear: Gear[]
  catalog: 'Messier' | 'NGC/IC' | string
  alias?: string
  hop?: string
  /** Caldwell catalogue number(s), when the object is in Patrick Moore's Caldwell list */
  caldwell?: number[]
}

export type DataEventCategory = 'comet' | 'mission' | 'deepsky' | 'eclipse' | 'meteor' | 'conjunction' | 'moon' | 'season' | 'other'

export interface DataEvent {
  id: string
  title: string
  category: DataEventCategory
  date: string
  endDate?: string
  dateConfidence?: 'exact' | 'approximate'
  description: string
  ra?: number
  dec?: number
  mag?: number
  gear?: Gear[]
  link?: string
}

export interface EventDb {
  schemaVersion: number
  dataVersion: string
  updated: string
  notes?: string
  events: DataEvent[]
  deepSky: DeepSkyObject[]
}

export type EventCategory = 'eclipse' | 'meteor' | 'conjunction' | 'deepsky' | 'moon' | 'mission'

export type Verdict =
  | 'Visible Tonight'
  | 'Visible'
  | 'Low Horizon'
  | 'Moonlight Washout'
  | 'Below Horizon'
  | 'Not Visible Here'
  | 'Check Finder Chart'

export interface SkyEvent {
  id: string
  title: string
  category: EventCategory
  /** Main instant (peak / exact time) in ms */
  time: number
  /** Optional activity span (meteor showers, missions) */
  activeFrom?: number
  activeTo?: number
  description: string
  /** null for events that are milestones rather than sights (seasons, missions) */
  verdict: Verdict | null
  verdictDetail?: string
  source: 'computed' | 'database'
  approximate?: boolean
  link?: string
  highlight?: boolean
}

export interface LogEntry {
  id: string
  date: string
  location: string
  sky_score: number
  targets_spotted: string[]
  gear_used: Gear
  seeing_notes: string
  createdAt: number
}

export interface Settings {
  locationId: string
  customLocations: ObsLocation[]
  bortleOverride: number | null
  gear: Gear
  redMode: boolean
  hour12: boolean
  remoteDbUrl: string
  updateManifestUrl: string
  autoSync: boolean
  manualMessier: string[]
}

export type TabId = 'tonight' | 'events' | 'sky' | 'solar' | 'log' | 'progress'
