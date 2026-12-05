/**
 * Main-thread front end for the event engine. Years are computed in a Web Worker (one request at a
 * time, with a client-side priority queue) and cached per location/settings/database; when workers
 * are unavailable the engine runs here instead, yielding between years.
 */
import type { EventDb, SkyEvent } from '../types'
import { eclipseTimeline, eventsForYear, filterRange, type EngineContext } from './eventEngine'
import type { EngineRequest, WorkerRequest, WorkerResponse } from './events.worker'

export type { EngineContext }

type Job = { key: string; ctxKey: string; req: EngineRequest; db?: EventDb; resolve: (e: SkyEvent[]) => void; reject: (err: Error) => void }

const cache = new Map<string, SkyEvent[]>()
const inflight = new Map<string, Promise<SkyEvent[]>>()
const queue: Job[] = []
let running: Job | null = null
let worker: Worker | null | undefined
let workerDbKey = ''
let seq = 0

export class CancelledError extends Error {
  constructor() {
    super('cancelled')
  }
}

const dbKeys = new WeakMap<EventDb, string>()
function hash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
/** Changes whenever the curated events or the catalogue change, even without a version bump. */
export function dbKeyOf(db: EventDb): string {
  let k = dbKeys.get(db)
  if (!k) {
    k = `${db.dataVersion}|${hash(JSON.stringify(db.events))}|${db.deepSky.length}`
    dbKeys.set(db, k)
  }
  return k
}
export const ctxKeyOf = (ctx: EngineContext) => `${ctx.loc.lat.toFixed(3)},${ctx.loc.lon.toFixed(3)}|${ctx.loc.name}|${ctx.bortle}|${ctx.tz}|${ctx.hour12}`

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    worker = new Worker(new URL('./events.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const job = running
      running = null
      if (!job) return
      if (ev.data.ok) job.resolve(ev.data.events)
      else job.reject(new Error(ev.data.error))
      pump()
    }
    worker.onerror = (ev) => {
      // A worker that fails to load or crashes: finish everything on the main thread from now on.
      ev.preventDefault()
      worker?.terminate()
      worker = null
      const job = running
      running = null
      if (job) queue.unshift(job)
      pump()
    }
  } catch {
    worker = null
  }
  return worker
}

function runLocally(job: Job): SkyEvent[] {
  const r = job.req
  return r.kind === 'year' ? eventsForYear(r.year, r.ctx, job.db as EventDb) : eclipseTimeline(r.from, r.to, r.ctx)
}

function pump(): void {
  if (running || queue.length === 0) return
  const job = queue.shift() as Job
  running = job
  const w = getWorker()
  if (w) {
    const req: WorkerRequest = { ...job.req, id: ++seq }
    if (req.kind === 'year' && req.dbKey !== workerDbKey) {
      req.db = job.db
      workerDbKey = req.dbKey
    }
    w.postMessage(req)
    return
  }
  // No worker: compute here, yielding to the UI between jobs.
  setTimeout(() => {
    try {
      job.resolve(runLocally(job))
    } catch (err) {
      job.reject(err instanceof Error ? err : new Error(String(err)))
    }
    running = null
    pump()
  }, 0)
}

function enqueue(key: string, ctxKey: string, req: Job['req'], db: EventDb | undefined, priority: boolean): Promise<SkyEvent[]> {
  const hit = cache.get(key)
  if (hit) return Promise.resolve(hit)
  const pending = inflight.get(key)
  if (pending) {
    if (priority) {
      // Move an already-queued job to the front.
      const i = queue.findIndex((j) => j.key === key)
      if (i > 0) queue.unshift(...queue.splice(i, 1))
    }
    return pending
  }
  // A new location or setting makes queued work for the old one pointless.
  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i].ctxKey !== ctxKey) {
      const [j] = queue.splice(i, 1)
      inflight.delete(j.key)
      j.reject(new CancelledError())
    }
  }
  const p = new Promise<SkyEvent[]>((resolve, reject) => {
    const job: Job = {
      key,
      ctxKey,
      req,
      db,
      resolve: (e) => {
        cache.set(key, e)
        inflight.delete(key)
        resolve(e)
      },
      reject: (err) => {
        inflight.delete(key)
        reject(err)
      },
    }
    if (priority) queue.unshift(job)
    else queue.push(job)
  })
  inflight.set(key, p)
  pump()
  return p
}

/** All events of one UTC year. */
export function yearEvents(year: number, ctx: EngineContext, db: EventDb, priority = false): Promise<SkyEvent[]> {
  const ck = ctxKeyOf(ctx)
  const dk = dbKeyOf(db)
  return enqueue(`y|${year}|${ck}|${dk}`, ck, { kind: 'year', year, ctx, dbKey: dk }, db, priority)
}

/** Cached result for a year, if it has been computed. */
export function cachedYear(year: number, ctx: EngineContext, db: EventDb): SkyEvent[] | undefined {
  return cache.get(`y|${year}|${ctxKeyOf(ctx)}|${dbKeyOf(db)}`)
}

/** Events in [from, to), sorted. */
export async function rangeEvents(from: number, to: number, ctx: EngineContext, db: EventDb): Promise<SkyEvent[]> {
  const y0 = new Date(from).getUTCFullYear()
  const y1 = new Date(to).getUTCFullYear()
  const years = await Promise.all(Array.from({ length: y1 - y0 + 1 }, (_, i) => yearEvents(y0 + i, ctx, db, true)))
  return years.flatMap((ev) => filterRange(ev, from, to)).sort((a, b) => a.time - b.time)
}

/** Eclipses and transits only, over many years. */
export function eclipseEvents(fromYear: number, toYear: number, ctx: EngineContext): Promise<SkyEvent[]> {
  const ck = ctxKeyOf(ctx)
  return enqueue(`e|${fromYear}-${toYear}|${ck}`, ck, { kind: 'eclipses', from: fromYear, to: toYear, ctx }, undefined, true)
}
