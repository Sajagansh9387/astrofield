import { useMemo } from 'react'
import { D2R } from '../lib/astro'

export interface DomeObject {
  id: string
  label: string
  alt: number
  az: number
  kind: 'planet' | 'moon' | 'dso' | 'radiant'
  mag: number | null
  showLabel: boolean
  /** Lower = more important when labels compete for space */
  priority: number
}

export interface DomeStar {
  name: string
  alt: number
  az: number
  mag: number
}

export interface DomePoint {
  alt: number
  az: number
}

export interface DomeConstellation extends DomePoint {
  name: string
  rank: number
}

interface Props {
  objects: DomeObject[]
  /** Named guide stars (labels for the brightest, twinkle) */
  stars: DomeStar[]
  /** Full star field to mag ~5 (once loaded) */
  field?: (DomePoint & { mag: number })[]
  /** Constellation figure polylines */
  figures?: DomePoint[][]
  constellations?: DomeConstellation[]
  facing: number
  selectedId: string | null
  onSelect: (id: string) => void
}

/** Star-field brightness classes: [faintest magnitude, dot diameter, opacity] */
const STAR_CLASSES: [number, number, number][] = [
  [1.5, 3.4, 1],
  [2.5, 2.5, 0.95],
  [3.5, 1.8, 0.85],
  [4.25, 1.3, 0.7],
  [9, 0.95, 0.55],
]

const SIZE = 360
const C = SIZE / 2
const R = SIZE / 2 - 22

/** Azimuthal-equidistant projection: zenith at centre, horizon at the rim, `facing` at the bottom. */
function project(alt: number, az: number, facing: number): [number, number] {
  const r = (R * (90 - alt)) / 90
  const a = (az - facing) * D2R
  return [C + r * Math.sin(a), C + r * Math.cos(a)]
}

type LabelStyle = 'object' | 'star' | 'constellation'

interface Label {
  key: string
  text: string
  x: number
  y: number
  anchor: 'start' | 'end' | 'middle'
  size: number
  style: LabelStyle
}

/** Greedy label placement: highest priority first, four candidate offsets, skip if no room. */
function layoutLabels(cands: { key: string; text: string; x: number; y: number; size: number; style: LabelStyle; force: boolean }[]): Label[] {
  const boxes: [number, number, number, number][] = []
  const out: Label[] = []
  const offsets: [number, number, 'start' | 'end'][] = [
    [8, -6, 'start'],
    [8, 11, 'start'],
    [-8, -6, 'end'],
    [-8, 11, 'end'],
  ]
  for (const c of cands) {
    const w = c.text.length * c.size * (c.style === 'constellation' ? 0.72 : 0.58)
    let placed = false
    // Constellation names sit centred on their position; everything else is offset from its marker.
    for (const [dx, dy, anchor] of c.style === 'constellation' ? ([[w / 2, c.size / 2, 'middle']] as const) : offsets) {
      const x0 = anchor === 'start' ? c.x + dx : c.x + dx - w
      const tx = anchor === 'middle' ? c.x : c.x + dx
      const y1 = c.y + dy + 2
      const box: [number, number, number, number] = [x0 - 1, y1 - c.size, x0 + w + 1, y1]
      const inside = box[0] >= 0 && box[2] <= SIZE && box[1] >= 0 && box[3] <= SIZE
      const clash = boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])
      if (inside && (!clash || c.force)) {
        boxes.push(box)
        out.push({ key: c.key, text: c.text, x: tx, y: c.y + dy, anchor, size: c.size, style: c.style })
        placed = true
        break
      }
    }
    if (!placed && c.force) out.push({ key: c.key, text: c.text, x: c.x + 8, y: c.y - 6, anchor: 'start', size: c.size, style: c.style })
  }
  return out
}

export function SkyDome({ objects: allObjects, stars: allStars, field, figures, constellations, facing, selectedId, onSelect }: Props) {
  const objects = allObjects.filter((o) => o.alt > -0.5)
  // With the full field loaded, guide-star circles are only needed for the brightest (they twinkle).
  const stars = allStars.filter((s) => s.alt > 0 && (!field || s.mag < 1.6))

  // The star field and figures are drawn facing north and turned as one group, so turning to face
  // another direction is a cheap transform rather than re-projecting a few thousand points.
  const fieldPaths = useMemo(() => {
    if (!field) return null
    const d = STAR_CLASSES.map(() => [] as string[])
    for (const s of field) {
      if (s.alt <= 0) continue
      const [x, y] = project(s.alt, s.az, 0)
      d[STAR_CLASSES.findIndex(([lim]) => s.mag <= lim)].push(`M${x.toFixed(1)} ${y.toFixed(1)}h0`)
    }
    return d.map((parts) => parts.join(''))
  }, [field])
  const figurePath = useMemo(() => {
    if (!figures) return null
    let d = ''
    for (const poly of figures) {
      let pen = false
      for (const p of poly) {
        // Points a little below the horizon keep lines running to the rim; the clip path trims them.
        if (p.alt < -25) {
          pen = false
          continue
        }
        const [x, y] = project(p.alt, p.az, 0)
        d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
        pen = true
      }
    }
    return d
  }, [figures])

  const labels = useMemo(() => {
    const cands = [
      ...objects
        .filter((o) => o.showLabel || o.id === selectedId)
        .map((o) => {
          const [x, y] = project(o.alt, o.az, facing)
          const sel = o.id === selectedId
          return { key: o.id, text: o.label, x, y, size: sel ? 11 : 9.5, style: 'object' as const, force: sel, pr: sel ? -1 : o.priority }
        }),
      ...stars
        .filter((s) => s.mag < 0.9)
        .map((s) => {
          const [x, y] = project(s.alt, s.az, facing)
          return { key: `star-${s.name}`, text: s.name, x, y, size: 7.5, style: 'star' as const, force: false, pr: 100 + s.mag }
        }),
      ...(constellations ?? [])
        .filter((c) => c.alt > 8)
        .map((c) => {
          const [x, y] = project(c.alt, c.az, facing)
          return { key: `con-${c.name}-${c.rank}-${Math.round(c.az)}`, text: c.name.toUpperCase(), x, y, size: 6.5, style: 'constellation' as const, force: false, pr: 200 + c.rank }
        }),
    ].sort((a, b) => a.pr - b.pr)
    return layoutLabels(cands)
  }, [objects, stars, constellations, facing, selectedId])
  const cardinals = [
    { az: 0, l: 'N' },
    { az: 45, l: 'NE' },
    { az: 90, l: 'E' },
    { az: 135, l: 'SE' },
    { az: 180, l: 'S' },
    { az: 225, l: 'SW' },
    { az: 270, l: 'W' },
    { az: 315, l: 'NW' },
  ]
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="anim-fade-in mx-auto w-full max-w-[480px] touch-manipulation select-none" role="img" aria-label="Sky dome: zenith at centre, horizon at the edge">
      <defs>
        <radialGradient id="skyg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--c-sky-1)" />
          <stop offset="100%" stopColor="var(--c-sky-2)" />
        </radialGradient>
      </defs>
      <circle cx={C} cy={C} r={R} fill="url(#skyg)" stroke="var(--c-border)" strokeWidth={1.5} />
      {[30, 60].map((alt) => (
        <circle key={alt} cx={C} cy={C} r={(R * (90 - alt)) / 90} fill="none" stroke="var(--c-grid)" strokeWidth={0.7} strokeDasharray="3 4" />
      ))}
      {cardinals.map((c) => {
        const [x, y] = project(0, c.az, facing)
        const [x2, y2] = project(-9, c.az, facing)
        return (
          <g key={c.l}>
            <line x1={C} y1={C} x2={x} y2={y} stroke="var(--c-grid)" strokeWidth={0.5} opacity={0.6} />
            <text x={x2} y={y2 + 4} textAnchor="middle" fontSize={c.l.length === 1 ? 13 : 9} fontWeight={c.l.length === 1 ? 700 : 500} fill={c.l.length === 1 ? 'var(--c-text)' : 'var(--c-muted)'}>
              {c.l}
            </text>
          </g>
        )
      })}
      {[30, 60].map((alt) => {
        const [x, y] = project(alt, facing + 180, facing)
        return (
          <text key={alt} x={x + 3} y={y - 2} fontSize={8} fill="var(--c-faint)">
            {alt}°
          </text>
        )
      })}
      <text x={C + 3} y={C - 3} fontSize={8} fill="var(--c-faint)">
        90°
      </text>

      <clipPath id="dome-clip">
        <circle cx={C} cy={C} r={R} />
      </clipPath>
      <g clipPath="url(#dome-clip)" pointerEvents="none">
        <g transform={`rotate(${facing.toFixed(2)} ${C} ${C})`}>
          {figurePath && <path d={figurePath} fill="none" stroke="var(--c-star)" strokeWidth={0.7} strokeLinejoin="round" opacity={0.3} className="anim-fade-in" />}
          {fieldPaths && (
            <g className="anim-fade-in" stroke="var(--c-star)" strokeLinecap="round">
              {fieldPaths.map((d, i) => (d ? <path key={i} d={d} strokeWidth={STAR_CLASSES[i][1]} opacity={STAR_CLASSES[i][2]} /> : null))}
            </g>
          )}
        </g>
      </g>
      {stars.map((s, i) => {
        const [x, y] = project(s.alt, s.az, facing)
        const r = Math.max(0.7, 2.8 - s.mag * 0.7)
        // The brightest stars twinkle gently, each on its own rhythm.
        const twinkle = s.mag < 1.6
        return (
          <circle
            key={s.name}
            cx={x}
            cy={y}
            r={r}
            fill="var(--c-star)"
            opacity={0.9}
            className={twinkle ? 'twinkle' : undefined}
            style={twinkle ? ({ '--tw': `${2.4 + (i % 5) * 0.6}s`, '--td': `${(i * 0.37) % 2.5}s` } as React.CSSProperties) : undefined}
          />
        )
      })}

      {objects.map((o) => {
        const [x, y] = project(o.alt, o.az, facing)
        const sel = o.id === selectedId
        return (
          <g key={o.id} onClick={() => onSelect(o.id)} className="cursor-pointer">
            {o.kind === 'moon' && (
              <>
                <circle cx={x} cy={y} r={8} fill="var(--c-moon)" opacity={0.95} />
                <circle cx={x} cy={y} r={14} fill="var(--c-moon)" opacity={0.12} />
              </>
            )}
            {o.kind === 'planet' && <circle cx={x} cy={y} r={Math.max(3, 5.5 - (o.mag ?? 1) * 0.6)} fill="var(--c-planet)" stroke="var(--c-bg)" strokeWidth={1.5} />}
            {o.kind === 'dso' && <circle cx={x} cy={y} r={4.5} fill="none" stroke="var(--c-dso)" strokeWidth={1.6} />}
            {o.kind === 'radiant' && (
              <g stroke="var(--c-meteor)" strokeWidth={1.4}>
                {[0, 45, 90, 135].map((a) => (
                  <line key={a} x1={x - 7 * Math.cos(a * D2R)} y1={y - 7 * Math.sin(a * D2R)} x2={x + 7 * Math.cos(a * D2R)} y2={y + 7 * Math.sin(a * D2R)} />
                ))}
              </g>
            )}
            {sel && (
              <>
                <circle key={`sel-${o.id}`} cx={x} cy={y} r={13} fill="none" stroke="var(--c-accent)" strokeWidth={2} className="anim-pop" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
                <circle cx={x} cy={y} r={13} fill="none" stroke="var(--c-accent)" strokeWidth={1.5} className="ring-pulse" />
              </>
            )}
            <circle cx={x} cy={y} r={16} fill="transparent" />
          </g>
        )
      })}
      <g pointerEvents="none">
        {labels.map((l) =>
          l.style === 'constellation' ? (
            <text key={l.key} x={l.x} y={l.y} textAnchor="middle" fontSize={l.size} letterSpacing={0.8} fill="var(--c-faint)" opacity={0.9}>
              {l.text}
            </text>
          ) : (
            <text key={l.key} x={l.x} y={l.y} textAnchor={l.anchor} fontSize={l.size} fontWeight={l.style === 'object' ? 650 : 400} fill={l.style === 'star' ? 'var(--c-muted)' : 'var(--c-text)'} stroke="var(--c-bg)" strokeWidth={l.style === 'star' ? 2 : 3} paintOrder="stroke">
              {l.text}
            </text>
          ),
        )}
      </g>
    </svg>
  )
}
