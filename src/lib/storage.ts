// Tiny typed wrapper around localStorage (the app's offline persistence layer).

export const KEYS = {
  settings: 'astro.settings.v1',
  log: 'astro.logbook.v1',
  remoteDb: 'astro.remoteDb.v1',
  syncMeta: 'astro.syncMeta.v1',
  history: 'astro.scoreHistory.v1',
  timer: 'astro.darkTimer.v1',
  update: 'astro.updateState.v1',
  weatherPrefix: 'astro.weather.v2.',
} as const

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function save<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (err) {
    // Quota exceeded: drop stale weather caches first, then retry once.
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i)
        if (k && k.startsWith(KEYS.weatherPrefix)) localStorage.removeItem(k)
      }
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      console.warn('localStorage write failed', key, err)
    }
  }
}

export function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
