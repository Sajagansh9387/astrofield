import { Geolocation } from '@capacitor/geolocation'
import { Capacitor } from '@capacitor/core'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DeepSkyObject, EventDb, Gear, LogEntry, NightForecast, ObsLocation, Settings, TabId } from '../types'
import { KEYS, load, save, uid } from '../lib/storage'
import { approxTimeZone, deviceTimeZone, fmtTime, isValidTimeZone, tonightKey } from '../lib/time'
import { computeForecast, fetchWeather, getCachedWeather, recordNightScore, type WeatherData } from '../services/weatherForecastService'
import { loadCatalog, mergeCatalog } from '../lib/catalog'
import { defaultRemoteDbUrl, getMergedDb, getSyncMeta, syncRemoteDb, type SyncMeta, type SyncResult } from '../services/eventDatabase'
import { defaultManifestUrl } from '../services/appUpdater'

export const PRESET_LOCATIONS: ObsLocation[] = [
  { id: 'bokaro', name: 'Bokaro Steel City', lat: 23.6693, lon: 86.1511, elevation: 210, bortle: 6, tz: 'Asia/Kolkata', kind: 'preset' },
  { id: 'dark-site', name: 'Rural Dark Site (Netarhat Plateau)', lat: 23.479, lon: 84.268, elevation: 1100, bortle: 4, tz: 'Asia/Kolkata', kind: 'preset' },
]

const DEFAULT_SETTINGS: Settings = {
  locationId: 'bokaro',
  customLocations: [],
  bortleOverride: null,
  gear: 'binoculars',
  redMode: false,
  hour12: false,
  remoteDbUrl: defaultRemoteDbUrl(),
  updateManifestUrl: defaultManifestUrl(),
  autoSync: true,
  manualMessier: [],
}

export type SyncState = SyncMeta & { syncing: boolean }

interface WeatherState {
  data: WeatherData | null
  source: 'network' | 'cache' | 'none'
  error?: string
  loading: boolean
}

interface AppCtx {
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  tab: TabId
  setTab: (t: TabId) => void
  now: number
  locations: ObsLocation[]
  location: ObsLocation
  tz: string
  bortle: number
  gear: Gear
  setLocation: (id: string) => void
  addCustomLocation: (loc: Omit<ObsLocation, 'id' | 'kind'>) => void
  removeCustomLocation: (id: string) => void
  useGps: () => Promise<string | null>
  weather: WeatherState
  refreshWeather: () => Promise<void>
  forecast: NightForecast[]
  tonight: string
  selectedKey: string
  setSelectedKey: (k: string) => void
  selectedNight: NightForecast | undefined
  db: EventDb
  sync: SyncState
  syncNow: () => Promise<SyncResult>
  log: LogEntry[]
  saveLogEntry: (e: Omit<LogEntry, 'id' | 'createdAt'> & { id?: string }) => void
  deleteLogEntry: (id: string) => void
  quickLog: (target: string) => void
  skyFocus: string | null
  setSkyFocus: (id: string | null) => void
  fmt: (ms: number | null | undefined) => string
}

const Ctx = createContext<AppCtx | null>(null)

export function useApp(): AppCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside provider')
  return v
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS, ...load<Partial<Settings>>(KEYS.settings, {}) }))
  const [tab, setTab] = useState<TabId>('tonight')
  const [now, setNow] = useState(() => Date.now())
  const [weather, setWeather] = useState<WeatherState>({ data: null, source: 'none', loading: false })
  const [baseDb, setDb] = useState<EventDb>(() => getMergedDb())
  // Extended OpenNGC catalogue, loaded after first paint and merged under the curated entries.
  const [catalog, setCatalog] = useState<DeepSkyObject[]>([])
  useEffect(() => {
    let alive = true
    void loadCatalog().then((c) => alive && setCatalog(c))
    return () => {
      alive = false
    }
  }, [])
  const db = useMemo<EventDb>(() => (catalog.length ? { ...baseDb, deepSky: mergeCatalog(baseDb.deepSky, catalog) } : baseDb), [baseDb, catalog])
  const [sync, setSync] = useState<SyncState>(() => ({ ...getSyncMeta(), syncing: false }))
  const [log, setLog] = useState<LogEntry[]>(() => load<LogEntry[]>(KEYS.log, []))
  const [selectedKey, setSelectedKey] = useState<string>('')
  const [skyFocus, setSkyFocus] = useState<string | null>(null)

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch }
      save(KEYS.settings, next)
      return next
    })
  }, [])

  // Clock tick (once a minute) for countdowns, timers and "tonight".
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(id)
  }, [])

  // Red-light theme on <html> (also recolours the status bar area via theme-color).
  useEffect(() => {
    document.documentElement.classList.toggle('theme-redlight', settings.redMode)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.redMode ? '#000000' : '#05070d')
  }, [settings.redMode])

  const locations = useMemo(() => [...PRESET_LOCATIONS, ...settings.customLocations], [settings.customLocations])
  const location = locations.find((l) => l.id === settings.locationId) ?? PRESET_LOCATIONS[0]
  const tz = isValidTimeZone(location.tz) ? location.tz : weather.data && isValidTimeZone(weather.data.timezone) ? weather.data.timezone : approxTimeZone(location.lon)
  const bortle = settings.bortleOverride ?? location.bortle
  const gear = settings.gear

  // Weather: cached instantly, refreshed from the network.
  const loadWeather = useCallback(
    async (force: boolean) => {
      const cached = getCachedWeather(location)
      setWeather((w) => ({ ...w, data: cached ?? w.data, source: cached ? 'cache' : w.source, loading: true }))
      const r = await fetchWeather(location, force)
      setWeather({ data: r.data, source: r.source, error: r.error, loading: false })
      if (r.data && !isValidTimeZone(location.tz) && isValidTimeZone(r.data.timezone) && location.kind !== 'preset') {
        updateSettings({ customLocations: settings.customLocations.map((c) => (c.id === location.id ? { ...c, tz: r.data?.timezone } : c)) })
      }
    },
    [location.id, location.lat, location.lon],
  )

  useEffect(() => {
    setWeather({ data: getCachedWeather(location), source: 'cache', loading: false })
    void loadWeather(false)
    const id = setInterval(() => void loadWeather(false), 30 * 60000)
    const onOnline = () => void loadWeather(true)
    window.addEventListener('online', onOnline)
    return () => {
      clearInterval(id)
      window.removeEventListener('online', onOnline)
    }
  }, [loadWeather])

  const tonight = tonightKey(now, tz)
  const forecast = useMemo(
    () => computeForecast(location, tz, tonight, 14, weather.data, bortle),
    [location.id, location.lat, location.lon, tz, tonight, weather.data, bortle],
  )
  const effectiveKey = forecast.some((n) => n.key === selectedKey) ? selectedKey : tonight
  const selectedNight = forecast.find((n) => n.key === effectiveKey)

  // Keep a history of each night's forecast score for the clear-sky hit-rate statistic.
  useEffect(() => {
    const t = forecast[0]
    if (t?.hasWeather) recordNightScore(t.key, t.score, location.name)
  }, [forecast, location.name])

  // Remote database sync.
  const syncing = useRef(false)
  const syncNow = useCallback(async (): Promise<SyncResult> => {
    if (syncing.current) return { ok: false, added: 0, updated: 0, dataVersion: null, error: 'Sync already running' }
    syncing.current = true
    setSync((s) => ({ ...s, syncing: true }))
    const r = await syncRemoteDb(settings.remoteDbUrl || defaultRemoteDbUrl())
    if (r.ok) setDb(getMergedDb())
    setSync({ ...getSyncMeta(), syncing: false })
    syncing.current = false
    return r
  }, [settings.remoteDbUrl])

  useEffect(() => {
    if (!settings.autoSync) return
    const meta = getSyncMeta()
    const stale = !meta.syncedAt || Date.now() - meta.syncedAt > 6 * 3600 * 1000
    if (stale) {
      const id = setTimeout(() => void syncNow(), 2500)
      return () => clearTimeout(id)
    }
  }, [settings.autoSync, syncNow])

  useEffect(() => {
    if (!settings.autoSync) return
    const onOnline = () => void syncNow()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [settings.autoSync, syncNow])

  const setLocation = useCallback((id: string) => updateSettings({ locationId: id, bortleOverride: null }), [updateSettings])

  const addCustomLocation = useCallback(
    (loc: Omit<ObsLocation, 'id' | 'kind'>) => {
      const id = uid('loc')
      updateSettings({ customLocations: [...settings.customLocations, { ...loc, id, kind: 'custom' }], locationId: id, bortleOverride: null })
    },
    [settings.customLocations, updateSettings],
  )

  const removeCustomLocation = useCallback(
    (id: string) => {
      updateSettings({
        customLocations: settings.customLocations.filter((c) => c.id !== id),
        locationId: settings.locationId === id ? 'bokaro' : settings.locationId,
      })
    },
    [settings.customLocations, settings.locationId, updateSettings],
  )

  const useGps = useCallback(async (): Promise<string | null> => {
    try {
      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] })
        if (perm.coarseLocation === 'denied' && perm.location === 'denied') return 'Location permission denied'
      }
      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 20000, maximumAge: 10 * 60000 })
      const gps: ObsLocation = {
        id: 'gps',
        name: `GPS ${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}`,
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        elevation: pos.coords.altitude ?? 0,
        bortle,
        tz: deviceTimeZone(),
        kind: 'gps',
      }
      updateSettings({ customLocations: [...settings.customLocations.filter((c) => c.id !== 'gps'), gps], locationId: 'gps', bortleOverride: null })
      return null
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not get a GPS fix'
    }
  }, [bortle, settings.customLocations, updateSettings])

  const saveLogEntry = useCallback((e: Omit<LogEntry, 'id' | 'createdAt'> & { id?: string }) => {
    setLog((prev) => {
      const entry: LogEntry = { ...e, id: e.id ?? uid('log'), createdAt: prev.find((p) => p.id === e.id)?.createdAt ?? Date.now() }
      const next = e.id ? prev.map((p) => (p.id === e.id ? entry : p)) : [entry, ...prev]
      next.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
      save(KEYS.log, next)
      return next
    })
  }, [])

  const deleteLogEntry = useCallback((id: string) => {
    setLog((prev) => {
      const next = prev.filter((p) => p.id !== id)
      save(KEYS.log, next)
      return next
    })
  }, [])

  /** One-tap "Spotted" from a target card: appends to (or creates) this night's log entry. */
  const quickLog = useCallback(
    (target: string) => {
      const night = forecast.find((n) => n.key === effectiveKey)
      const existing = log.find((e) => e.date === effectiveKey && e.location === location.name)
      if (existing) {
        if (existing.targets_spotted.includes(target)) return
        saveLogEntry({ ...existing, targets_spotted: [...existing.targets_spotted, target] })
      } else {
        saveLogEntry({ date: effectiveKey, location: location.name, sky_score: night?.score ?? 0, targets_spotted: [target], gear_used: gear, seeing_notes: '' })
      }
    },
    [forecast, effectiveKey, log, location.name, gear, saveLogEntry],
  )

  const fmt = useCallback((ms: number | null | undefined) => fmtTime(ms, tz, settings.hour12), [tz, settings.hour12])

  const value: AppCtx = {
    settings,
    updateSettings,
    tab,
    setTab,
    now,
    locations,
    location,
    tz,
    bortle,
    gear,
    setLocation,
    addCustomLocation,
    removeCustomLocation,
    useGps,
    weather,
    refreshWeather: () => loadWeather(true),
    forecast,
    tonight,
    selectedKey: effectiveKey,
    setSelectedKey,
    selectedNight,
    db,
    sync,
    syncNow,
    log,
    saveLogEntry,
    deleteLogEntry,
    quickLog,
    skyFocus,
    setSkyFocus,
    fmt,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
