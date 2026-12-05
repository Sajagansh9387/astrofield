/**
 * Event database: the bundled src/data/events.json (comets, missions, deep-sky catalogue) merged
 * with a remote copy fetched from GitHub whenever the device is online, cached in localStorage so
 * the merged database survives offline field trips.
 *
 * The algorithmic event engine lives in ./eventEngine (pure, runs in a Web Worker via ./eventClient).
 */
import bundledJson from '../data/events.json'
import type { DataEvent, DeepSkyObject, EventDb } from '../types'
import { getJson, isOnline } from '../lib/http'
import { KEYS, load, save } from '../lib/storage'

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
