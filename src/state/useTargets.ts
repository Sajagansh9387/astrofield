import { useMemo } from 'react'
import { rankTargets, type RankResult } from '../lib/targets'
import type { NightForecast } from '../types'
import { useApp } from './AppContext'

const cache = new Map<string, RankResult>()

/** Ranked targets for a night (memoised across tabs so the Sky Map reuses the Tonight work). */
export function useTargets(night: NightForecast | undefined): RankResult | null {
  const { location, gear, bortle, db, fmt, settings } = useApp()
  return useMemo(() => {
    if (!night) return null
    const key = [night.key, location.id, location.lat, location.lon, gear, bortle, db.dataVersion, db.deepSky.length, night.alerts.length, settings.hour12].join('|')
    const hit = cache.get(key)
    if (hit) return hit
    const r = rankTargets({ loc: location, night, gear, bortle, catalog: db.deepSky, fmtTime: fmt })
    if (cache.size > 24) cache.clear()
    cache.set(key, r)
    return r
  }, [night, location.id, location.lat, location.lon, gear, bortle, db, fmt])
}
