// Time-zone aware helpers. All instants are epoch milliseconds; "night keys" are the local
// calendar date (YYYY-MM-DD) on which a night begins at the observing site.

const dtfCache = new Map<string, Intl.DateTimeFormat>()

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** Approximate IANA zone from longitude when the real zone is unknown (whole hours only). */
export function approxTimeZone(lon: number): string {
  const off = Math.round(lon / 15)
  if (off === 0) return 'UTC'
  // Etc/GMT zones use inverted signs: Etc/GMT-5 is UTC+5.
  return `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}`
}

export function isValidTimeZone(tz: string | undefined): tz is string {
  if (!tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    dtfCache.set(tz, f)
  }
  return f
}

export interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

export function zonedParts(ms: number, tz: string): ZonedParts {
  const out: Record<string, number> = {}
  for (const p of partsFormatter(tz).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value)
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second,
  }
}

/** Offset of `tz` from UTC at instant `ms`, in minutes (e.g. +330 for India). */
export function tzOffsetMinutes(tz: string, ms: number): number {
  const p = zonedParts(ms, tz)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000)
}

/** Epoch ms of a local wall-clock time in `tz`. */
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, tz: string): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  let off = tzOffsetMinutes(tz, guess)
  let utc = guess - off * 60000
  const off2 = tzOffsetMinutes(tz, utc)
  if (off2 !== off) {
    off = off2
    utc = guess - off * 60000
  }
  return utc
}

export const pad2 = (n: number) => String(n).padStart(2, '0')

export function dateKey(ms: number, tz: string): string {
  const p = zonedParts(ms, tz)
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
}

export function parseKey(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split('-').map(Number)
  return { y, m, d }
}

export function addDaysToKey(key: string, days: number): string {
  const { y, m, d } = parseKey(key)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`
}

/** Local noon of the night key — the anchor from which a night's events are searched. */
export function keyNoon(key: string, tz: string): number {
  const { y, m, d } = parseKey(key)
  return zonedToUtc(y, m, d, 12, 0, tz)
}

/**
 * The night that is "tonight" at the site. Before local noon we are still inside the
 * night that began yesterday evening, so field use at 2 AM shows the current night.
 */
export function tonightKey(now: number, tz: string): string {
  const p = zonedParts(now, tz)
  const key = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
  return p.hour < 12 ? addDaysToKey(key, -1) : key
}

const fmtCache = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string, opts: Intl.DateTimeFormatOptions, tag: string): Intl.DateTimeFormat {
  const k = `${tz}|${tag}`
  let f = fmtCache.get(k)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...opts })
    fmtCache.set(k, f)
  }
  return f
}

export function fmtTime(ms: number | null | undefined, tz: string, hour12 = false): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  if (hour12) {
    return fmt(tz, { hour: 'numeric', minute: '2-digit', hour12: true }, 'h12')
      .format(new Date(ms))
      .replace(' ', ' ')
  }
  return fmt(tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, 'h24').format(new Date(ms))
}

export function fmtDate(ms: number, tz: string, style: 'short' | 'long' | 'weekday' | 'year' = 'short'): string {
  const opts: Record<string, Intl.DateTimeFormatOptions> = {
    short: { day: 'numeric', month: 'short' },
    long: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
    weekday: { weekday: 'short' },
    year: { day: 'numeric', month: 'short', year: 'numeric' },
  }
  return fmt(tz, opts[style], style).format(new Date(ms))
}

export function fmtDateTime(ms: number, tz: string, hour12 = false): string {
  return `${fmtDate(ms, tz, 'long')} · ${fmtTime(ms, tz, hour12)}`
}

export function fmtDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60000))
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

export function fmtAgo(ms: number | null | undefined, now = Date.now()): string {
  if (!ms) return 'never'
  const s = Math.round((now - ms) / 1000)
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}

/** Countdown badge text: "in 3h", "in 5d", "in 2y 3mo". */
export function fmtCountdown(target: number, now = Date.now()): string {
  const diff = target - now
  const abs = Math.abs(diff)
  const day = 86400000
  let txt: string
  if (abs < 3600000) txt = `${Math.max(1, Math.round(abs / 60000))}m`
  else if (abs < day) txt = `${Math.round(abs / 3600000)}h`
  else if (abs < 60 * day) txt = `${Math.round(abs / day)}d`
  else if (abs < 365 * day) txt = `${Math.round(abs / (30.44 * day))}mo`
  else {
    const y = Math.floor(abs / (365.25 * day))
    const mo = Math.round((abs - y * 365.25 * day) / (30.44 * day))
    txt = mo > 0 && mo < 12 ? `${y}y ${mo}mo` : `${y}y`
  }
  return diff >= 0 ? `in ${txt}` : `${txt} ago`
}

/** Mission-style countdown: T−05:32, T−124d, T−3y 41d (T+ once it has passed). */
export function tMinus(t: number, now: number): string {
  const d = t - now
  const a = Math.abs(d)
  const sign = d >= 0 ? 'T−' : 'T+'
  if (a < 86400000) return `${sign}${String(Math.floor(a / 3600000)).padStart(2, '0')}:${String(Math.floor((a % 3600000) / 60000)).padStart(2, '0')}`
  if (a < 365 * 86400000) return `${sign}${Math.floor(a / 86400000)}d`
  const y = Math.floor(a / (365.25 * 86400000))
  return `${sign}${y}y ${Math.floor((a - y * 365.25 * 86400000) / 86400000)}d`
}
