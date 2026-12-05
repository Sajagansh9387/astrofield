/**
 * Runs the event engine off the main thread. Requests are answered one at a time; the client
 * (./eventClient) keeps its own priority queue so a year the user jumps to is computed next.
 */
import type { EventDb, SkyEvent } from '../types'
import { eclipseTimeline, eventsForYear, type EngineContext } from './eventEngine'

export type EngineRequest = { kind: 'year'; year: number; ctx: EngineContext; dbKey: string } | { kind: 'eclipses'; from: number; to: number; ctx: EngineContext }
/** `db` is only sent when the worker's copy is out of date. */
export type WorkerRequest = EngineRequest & { id: number; db?: EventDb }

export type WorkerResponse = { id: number; ok: true; events: SkyEvent[]; ms: number } | { id: number; ok: false; error: string }

// The app compiles against the DOM lib; type just the bits of the worker scope used here.
const scope = self as unknown as { onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null; postMessage(msg: WorkerResponse): void }

let db: EventDb | null = null
let dbKey = ''

scope.onmessage = (ev) => {
  const r = ev.data
  const t0 = performance.now()
  try {
    let events: SkyEvent[]
    if (r.kind === 'year') {
      if (r.db) {
        db = r.db
        dbKey = r.dbKey
      }
      if (!db || dbKey !== r.dbKey) throw new Error('worker has a stale event database')
      events = eventsForYear(r.year, r.ctx, db)
    } else {
      events = eclipseTimeline(r.from, r.to, r.ctx)
    }
    scope.postMessage({ id: r.id, ok: true, events, ms: performance.now() - t0 })
  } catch (err) {
    scope.postMessage({ id: r.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
