import { useMemo, useState } from 'react'
import { LANDSCAPE_QUERY, useMediaQuery } from '../lib/motion'
import { useApp } from '../state/AppContext'
import type { NightForecast } from '../types'

/**
 * Night timeline: one bar per 20 min (score, 0–100) from sunset to sunrise. Twilight bars are
 * dimmed, the best window is bracketed, and a strip underneath marks when the Moon is up.
 * Tap/hover a bar for the exact numbers.
 */
export function HourlyTimeline({ night }: { night: NightForecast }) {
  const { fmt } = useApp()
  const [idx, setIdx] = useState<number | null>(null)
  const s = night.samples
  // Wider canvas on landscape screens so the chart keeps a sensible height.
  const wide = useMediaQuery(LANDSCAPE_QUERY)
  const W = wide ? 640 : 340
  const H = 120
  const top = 8
  const plotH = 78
  const n = s.length
  const bw = W / Math.max(1, n)
  const ticks = useMemo(() => {
    const out: { x: number; label: string }[] = []
    s.forEach((p, i) => {
      if (i % (wide ? 3 : 6) === (wide ? 1 : 3) && i < n - 2) out.push({ x: i * bw + bw / 2, label: fmt(p.t) })
    })
    return out
  }, [s, n, bw, fmt, wide])
  const win = night.bestWindow
  const wx0 = win ? s.findIndex((p) => p.t >= win.start) * bw : 0
  const wx1 = win ? (s.findIndex((p) => p.t >= win.end) < 0 ? n : s.findIndex((p) => p.t >= win.end)) * bw : 0
  const sel = idx != null ? s[idx] : null

  return (
    <div>
      <div className="mb-1 flex min-h-10 items-start justify-between text-xs text-muted">
        {sel ? (
          <p className="mono text-[11.5px] leading-snug">
            <span className="font-semibold text-ink">{fmt(sel.t)}</span> · score <span className="font-semibold text-ink">{sel.score}</span>
            {sel.cloud != null && <> · cloud {Math.round(sel.cloud)}%</>}
            {sel.humidity != null && <> · RH {Math.round(sel.humidity)}%</>}
            {sel.wind != null && <> · wind {Math.round(sel.wind)} km/h</>}
            <br />
            Moon {sel.moonAlt > 0 ? `${Math.round(sel.moonAlt)}° up` : 'below horizon'} · {sel.dark ? 'dark sky' : 'twilight'}
          </p>
        ) : (
          <p>Tap a bar for details. Taller = better; dim bars are twilight.</p>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none" role="img" aria-label="Observing score through the night" onPointerLeave={() => setIdx(null)}>
        {[40, 65, 85].map((g) => (
          <line key={g} x1={0} x2={W} y1={top + plotH - (g / 100) * plotH} y2={top + plotH - (g / 100) * plotH} stroke="var(--c-grid)" strokeWidth={0.5} strokeDasharray="2 3" />
        ))}
        {win && <rect x={wx0} y={top - 6} width={Math.max(2, wx1 - wx0)} height={3} rx={1.5} fill="var(--c-accent)" />}
        {s.map((p, i) => {
          const h = Math.max(1.5, (p.score / 100) * plotH)
          const x = i * bw + 1
          const w = Math.max(1, bw - 2)
          return (
            <g key={p.t}>
              <path
                d={`M ${x} ${top + plotH} V ${top + plotH - h + Math.min(2, w / 2)} Q ${x} ${top + plotH - h} ${x + Math.min(2, w / 2)} ${top + plotH - h} H ${x + w - Math.min(2, w / 2)} Q ${x + w} ${top + plotH - h} ${x + w} ${top + plotH - h + Math.min(2, w / 2)} V ${top + plotH} Z`}
                fill={idx === i ? 'var(--c-text)' : 'var(--c-accent)'}
                opacity={p.dark ? 1 : 0.35}
                className="bar-grow"
                style={{ '--i': i, transition: 'fill 0.2s' } as React.CSSProperties}
              />
              {p.moonAlt > 0 && <rect x={x} y={top + plotH + 5} width={w} height={4} rx={1} fill="var(--c-moon)" opacity={0.25 + 0.6 * p.moonIllum} />}
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" onPointerEnter={() => setIdx(i)} onPointerDown={() => setIdx(i)} />
            </g>
          )
        })}
        <line x1={0} x2={W} y1={top + plotH} y2={top + plotH} stroke="var(--c-border)" strokeWidth={1} />
        {ticks.map((t) => (
          <text key={t.x} x={t.x} y={H - 2} textAnchor="middle" fontSize={9} fill="var(--c-muted)" fontFamily="var(--font-mono)">
            {t.label}
          </text>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1 w-4 rounded bg-accent" /> best window
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1 w-4 rounded" style={{ background: 'var(--c-moon)', opacity: 0.7 }} /> Moon above horizon
        </span>
      </div>
    </div>
  )
}
