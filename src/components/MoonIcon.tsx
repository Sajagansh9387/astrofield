/**
 * Moon phase glyph. phaseDeg: 0 = new, 90 = first quarter, 180 = full, 270 = last quarter.
 * Lit limb is on the right while waxing (northern view); `mirror` flips it for southern sites.
 */
export function MoonIcon({ phaseDeg, size = 24, mirror = false, className }: { phaseDeg: number; size?: number; mirror?: boolean; className?: string }) {
  const r = size / 2 - 1
  const c = size / 2
  const p = (((phaseDeg % 360) + 360) % 360) * (Math.PI / 180)
  const waxing = phaseDeg % 360 < 180
  const k = (1 - Math.cos(p)) / 2
  const rx = Math.abs(Math.cos(p)) * r
  const crescent = k < 0.5
  // Lit limb: right half when waxing, left half when waning.
  const limbSweep = waxing ? 1 : 0
  const termSweep = waxing ? (crescent ? 0 : 1) : crescent ? 1 : 0
  const d = `M ${c} ${c - r} A ${r} ${r} 0 0 ${limbSweep} ${c} ${c + r} A ${rx} ${r} 0 0 ${termSweep} ${c} ${c - r} Z`
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label={`Moon ${Math.round(k * 100)}% lit`} style={mirror ? { transform: 'scaleX(-1)' } : undefined}>
      <circle cx={c} cy={c} r={r} fill="var(--c-surface-2)" stroke="var(--c-border)" strokeWidth={1} />
      {k > 0.01 && <path d={d} fill="var(--c-moon)" />}
    </svg>
  )
}
