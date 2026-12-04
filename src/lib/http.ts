import { Capacitor, CapacitorHttp } from '@capacitor/core'

/**
 * GET a JSON document with a timeout. On Android/iOS the request goes through Capacitor's
 * native HTTP stack, which follows redirects (e.g. GitHub release downloads) and is not
 * subject to WebView CORS rules. In the browser it falls back to fetch().
 */
export async function getJson<T>(url: string, timeoutMs = 15000, cacheBust = true): Promise<T> {
  // Cache-busting keeps raw.githubusercontent.com (5-minute CDN cache) from serving stale JSON.
  const finalUrl = cacheBust ? `${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}` : url
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url: finalUrl,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: 'json',
      headers: { Accept: 'application/json' },
    })
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`)
    return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(finalUrl, { signal: ctrl.signal, cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

export function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false
}
