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

interface Props {
  objects: DomeObject[]
  stars: DomeStar[]
  lines: [DomeStar, DomeStar][]
  facing: number
  selectedId: string | null
  onSelect: (id: string) => void
}

const SIZE = 360
const C = SIZE / 2
const R = SIZE / 2 - 22

/** Azimuthal-equidistant projection: zenith at centre, horizon at the rim, `facing` at the bottom. */
function project(alt: number, az: number, facing: number): [number, number] {
  const r = (R * (90 - alt)) / 90
  const a = (az - facing) * D2R
  return [C + r * Math.sin(a), C + r * Math.cos(a)]
}

interface Label {
  key: string
  text: string
  x: number
  y: number
  anchor: 'start' | 'end'
  size: number
  bold: boolean
  muted: boolean
}

/** Greedy label placement: highest priority first, four candidate offsets, skip if no room. */
function layoutLabels(cands: { key: string; text: string; x: number; y: number; size: number; bold: boolean; muted: boolean; force: boolean }[]): Label[] {
  const boxes: [number, number, number, number][] = []
  const out: Label[] = []
  const offsets: [number, number, 'start' | 'end'][] = [
    [8, -6, 'start'],
    [8, 11, 'start'],
    [-8, -6, 'end'],
    [-8, 11, 'end'],
  ]
  for (const c of cands) {
    const w = c.text.length * c.size * 0.58
    let placed = false
    for (const [dx, dy, anchor] of offsets) {
      const x0 = anchor === 'start' ? c.x + dx : c.x + dx - w
      const y1 = c.y + dy + 2
      const box: [number, number, number, number] = [x0 - 1, y1 - c.size, x0 + w + 1, y1]
      const inside = box[0] >= 0 && box[2] <= SIZE && box[1] >= 0 && box[3] <= SIZE
      const clash = boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])
      if (inside && (!clash || c.force)) {
        boxes.push(box)
        out.push({ key: c.key, text: c.text, x: c.x + dx, y: c.y + dy, anchor, size: c.size, bold: c.bold, muted: c.muted })
        placed = true
        break
      }
    }
    if (!placed && c.force) out.push({ key: c.key, text: c.text, x: c.x + 8, y: c.y - 6, anchor: 'start', size: c.size, bold: c.bold, muted: c.muted })
  }
  return out
}

export function SkyDome({ objects: allObjects, stars: allStars, lines: allLines, facing, selectedId, onSelect }: Props) {
  const objects = allObjects.filter((o) => o.alt > -0.5)
  const stars = allStars.filter((s) => s.alt > 0)
  const lines = allLines.filter(([a, b]) => a.alt > 0 && b.alt > 0)
  const labels = useMemo(() => {
    const cands = [
      ...objects
        .filter((o) => o.showLabel || o.id === selectedId)
        .map((o) => {
          const [x, y] = project(o.alt, o.az, facing)
          const sel = o.id === selectedId
          return { key: o.id, text: o.label, x, y, size: sel ? 11 : 9.5, bold: true, muted: false, force: sel, pr: sel ? -1 : o.priority }
        }),
      ...stars
        .filter((s) => s.mag < 0.9)
        .map((s) => {
          const [x, y] = project(s.alt, s.az, facing)
          return { key: `star-${s.name}`, text: s.name, x, y, size: 7.5, bold: false, muted: true, force: false, pr: 100 + s.mag }
        }),
    ].sort((a, b) => a.pr - b.pr)
    return layoutLabels(cands)
  }, [objects, stars, facing, selectedId])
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
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx-auto w-full max-w-[480px] touch-manipulation select-none" role="img" aria-label="Sky dome: zenith at centre, horizon at the edge">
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

      {lines.map(([a, b], i) => {
        const [x1, y1] = project(a.alt, a.az, facing)
        const [x2, y2] = project(b.alt, b.az, facing)
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--c-star)" strokeWidth={0.6} opacity={0.35} />
      })}
      {stars.map((s) => {
        const [x, y] = project(s.alt, s.az, facing)
        const r = Math.max(0.7, 2.8 - s.mag * 0.7)
        return (
          <circle key={s.name} cx={x} cy={y} r={r} fill="var(--c-star)" opacity={0.9} />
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
            {sel && <circle cx={x} cy={y} r={13} fill="none" stroke="var(--c-accent)" strokeWidth={2} />}
            <circle cx={x} cy={y} r={16} fill="transparent" />
          </g>
        )
      })}
      <g pointerEvents="none">
        {labels.map((l) => (
          <text key={l.key} x={l.x} y={l.y} textAnchor={l.anchor} fontSize={l.size} fontWeight={l.bold ? 650 : 400} fill={l.muted ? 'var(--c-muted)' : 'var(--c-text)'} stroke="var(--c-bg)" strokeWidth={l.muted ? 2 : 3} paintOrder="stroke">
            {l.text}
          </text>
        ))}
      </g>
    </svg>
  )
}
