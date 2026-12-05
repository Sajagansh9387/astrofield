import { useAnimatedNumber } from '../lib/motion'
import type { ScoreLabel } from '../types'
import { SCORE_CLASSES, cx } from './ui'

/** Semicircular 0–100 gauge; the number and label carry the meaning, colour only reinforces it. */
export function ScoreGauge({ score, label, size = 200 }: { score: number; label: ScoreLabel; size?: number }) {
  const stroke = 14
  const r = size / 2 - stroke
  const cx0 = size / 2
  const cy0 = size / 2
  const arc = (from: number, to: number) => {
    const a0 = Math.PI * (1 - from / 100)
    const a1 = Math.PI * (1 - to / 100)
    const x0 = cx0 + r * Math.cos(a0)
    const y0 = cy0 - r * Math.sin(a0)
    const x1 = cx0 + r * Math.cos(a1)
    const y1 = cy0 - r * Math.sin(a1)
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`
  }
  const c = SCORE_CLASSES[label]
  // Sweep the arc and count the number up (from 0 on first show, then from the previous night's score).
  const shown = useAnimatedNumber(score, 900)
  return (
    <div className="relative" style={{ width: size, height: size / 2 + 26 }} role="img" aria-label={`Observing score ${score} out of 100, ${label}`}>
      <svg width={size} height={size / 2 + 8} viewBox={`0 0 ${size} ${size / 2 + 8}`}>
        <path d={arc(0, 100)} fill="none" stroke="var(--c-border)" strokeWidth={stroke} strokeLinecap="round" />
        {[40, 65, 85].map((t) => {
          const a = Math.PI * (1 - t / 100)
          return <line key={t} x1={cx0 + (r - stroke / 2 - 2) * Math.cos(a)} y1={cy0 - (r - stroke / 2 - 2) * Math.sin(a)} x2={cx0 + (r + stroke / 2 + 2) * Math.cos(a)} y2={cy0 - (r + stroke / 2 + 2) * Math.sin(a)} stroke="var(--c-bg)" strokeWidth={2} />
        })}
        {shown > 0.5 && <path d={arc(0, Math.max(1.5, shown))} fill="none" stroke={c.stroke} strokeWidth={stroke} strokeLinecap="round" style={{ transition: 'stroke 0.4s' }} />}
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
        <span className="tabular text-5xl font-bold leading-none tracking-tight">{Math.round(shown)}</span>
        <span key={label} className={cx('anim-pop mt-1 text-sm font-semibold uppercase tracking-wider', c.text)}>
          {label}
        </span>
      </div>
    </div>
  )
}
