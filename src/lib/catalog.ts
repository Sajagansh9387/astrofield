/**
 * The extended deep-sky catalogue (src/data/catalog.json, derived from OpenNGC, CC BY-SA 4.0).
 * It is loaded lazily so it never delays the first screen, and it ships with the app / OTA bundle
 * rather than the synced database, so syncs stay small. Curated entries (events.json and the remote
 * database) take precedence over catalogue rows with the same id.
 */
import type { DeepSkyObject, Gear } from '../types'

type Row = [string, string, string, string, number, number, number, number, string, number, string, number]

const GEAR_CODE: Record<string, Gear> = { n: 'naked', b: 'binoculars', t: 'telescope' }

let promise: Promise<DeepSkyObject[]> | null = null

export function loadCatalog(): Promise<DeepSkyObject[]> {
  promise ??= import('../data/catalog.json')
    .then((m) => (m.default.rows as unknown as Row[]).map(expand))
    .catch((err) => {
      promise = null
      console.warn('Deep-sky catalogue failed to load', err)
      return []
    })
  return promise
}

function expand([id, name, type, con, ra, dec, mag, sizeArcmin, size, showpiece, gear, caldwell]: Row): DeepSkyObject {
  return {
    id,
    name: name || id,
    type,
    con,
    ra,
    dec,
    mag,
    sizeArcmin,
    size,
    showpiece,
    gear: [...gear].map((g) => GEAR_CODE[g]).filter(Boolean),
    catalog: /^(NGC|IC)\d/.test(id) ? 'NGC/IC' : /^C\d/.test(id) ? 'Caldwell' : /^B\d/.test(id) ? 'Barnard' : 'Other',
    alias: caldwell ? `Caldwell ${caldwell}` : undefined,
    caldwell: caldwell ? [caldwell] : undefined,
  }
}

/** Catalogue rows first, then curated/remote entries replacing any with the same id. */
export function mergeCatalog(curated: DeepSkyObject[], catalog: DeepSkyObject[]): DeepSkyObject[] {
  if (catalog.length === 0) return curated
  const byId = new Map<string, DeepSkyObject>()
  for (const o of catalog) byId.set(o.id, o)
  for (const o of curated) byId.set(o.id, o)
  return [...byId.values()]
}
