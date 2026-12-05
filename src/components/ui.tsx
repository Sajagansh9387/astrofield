import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ScoreLabel, Verdict } from '../types'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function Card({
  children,
  className,
  title,
  icon,
  action,
  accent = false,
  hud = false,
}: {
  children: ReactNode
  className?: string
  title?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  /** Highlighted frame (best window, #1 target…) */
  accent?: boolean
  /** HUD corner brackets */
  hud?: boolean
}) {
  return (
    <section className={cx('panel p-4', accent && 'panel-accent', hud && 'hud', className)}>
      {(title || action) && (
        <header className="mb-3 flex min-h-6 items-center justify-between gap-2">
          <h2 className="flex min-w-0 items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
            {icon && <span className="flex shrink-0 text-accent [&_svg]:size-4">{icon}</span>}
            <span className="truncate">{title}</span>
          </h2>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function Button({ children, className, variant = 'soft', size = 'md', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'solid' | 'soft' | 'ghost'; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 rounded-[10px] font-medium transition active:scale-[0.97] disabled:opacity-40',
        size === 'sm' && 'min-h-9 px-3 text-[13px]',
        size === 'md' && 'min-h-11 px-4 text-[14.5px]',
        size === 'lg' && 'min-h-13 px-5 text-[15px] font-semibold',
        variant === 'solid' && 'bg-accent font-semibold text-accent-ink shadow-[0_6px_24px_-10px_var(--c-accent)] hover:brightness-110',
        variant === 'soft' && 'border border-line bg-surface-2 text-ink hover:border-line-strong',
        variant === 'ghost' && 'text-muted hover:text-ink',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Chip({ active, children, onClick, className }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'min-h-9 shrink-0 rounded-lg border px-3 text-[13px] font-medium transition-colors duration-200 active:scale-[0.97]',
        active ? 'tint-accent border-accent/60 text-accent' : 'border-line bg-surface-2 text-muted hover:text-ink',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { value: T; label: ReactNode; icon?: ReactNode }[]; onChange: (v: T) => void; className?: string }) {
  const index = options.findIndex((o) => o.value === value)
  return (
    <div role="radiogroup" className={cx('relative flex rounded-[11px] border border-line bg-surface-2 p-1', className)}>
      {/* Pill that slides to the selected option */}
      {index >= 0 && (
        <span
          aria-hidden
          className="tint-accent pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg border border-accent/50 transition-transform duration-300"
          style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${index * 100}%)`, transitionTimingFunction: 'var(--ease-out)' }}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'relative flex min-h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium transition-[color,transform] duration-300 active:scale-[0.96]',
            value === o.value ? 'text-accent' : 'text-muted',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export const SCORE_CLASSES: Record<ScoreLabel, { text: string; bg: string; border: string; stroke: string; tint: string }> = {
  Prime: { text: 'text-prime', bg: 'bg-prime', border: 'border-prime/50', stroke: 'var(--c-prime)', tint: 'tint-prime' },
  Good: { text: 'text-good', bg: 'bg-good', border: 'border-good/50', stroke: 'var(--c-good)', tint: 'tint-good' },
  Fair: { text: 'text-fair', bg: 'bg-fair', border: 'border-fair/50', stroke: 'var(--c-fair)', tint: 'tint-fair' },
  Poor: { text: 'text-poor', bg: 'bg-poor', border: 'border-poor/50', stroke: 'var(--c-poor)', tint: 'tint-poor' },
}

/** Status badge: colour + always a text label (never colour alone). */
export function ScoreBadge({ label, score, className }: { label: ScoreLabel; score?: number; className?: string }) {
  const c = SCORE_CLASSES[label]
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider', c.border, c.text, c.tint, className)}>
      <span className={cx('h-1.5 w-1.5 rounded-full', c.bg)} aria-hidden />
      {score != null && <span className="tabular">{score}</span>}
      {label}
    </span>
  )
}

const VERDICT_STYLE: Record<Verdict, string> = {
  'Visible Tonight': 'border-prime/50 text-prime tint-prime',
  Visible: 'border-good/50 text-good tint-good',
  'Low Horizon': 'border-fair/50 text-fair tint-fair',
  'Moonlight Washout': 'border-fair/50 text-fair tint-fair',
  'Below Horizon': 'border-poor/50 text-poor tint-poor',
  'Not Visible Here': 'border-poor/50 text-poor tint-poor',
  'Check Finder Chart': 'border-line text-muted',
}
const VERDICT_GLYPH: Record<Verdict, string> = {
  'Visible Tonight': '●',
  Visible: '●',
  'Low Horizon': '◐',
  'Moonlight Washout': '☾',
  'Below Horizon': '○',
  'Not Visible Here': '○',
  'Check Finder Chart': '⌖',
}

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider', VERDICT_STYLE[verdict])}>
      <span aria-hidden>{VERDICT_GLYPH[verdict]}</span>
      {verdict}
    </span>
  )
}

/** Telemetry readout: monospaced caption, prominent value, optional note. */
export function Stat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cx('min-w-0 rounded-[10px] border border-line bg-surface-2 px-3 py-2.5', className)}>
      <div className="label flex items-center gap-1 !text-[10px] leading-tight">{label}</div>
      <div className="mono mt-1 text-[17px] font-semibold leading-tight text-ink">{value}</div>
      {sub && <div className="mt-0.5 text-[11.5px] leading-snug text-faint">{sub}</div>}
    </div>
  )
}

/** Small status light with a label: GO / HOLD / NO-GO style indicators. */
export function StatusLight({ tone, children, blink = false }: { tone: 'prime' | 'good' | 'fair' | 'poor' | 'accent' | 'muted'; children?: ReactNode; blink?: boolean }) {
  const color = { prime: 'text-prime', good: 'text-good', fair: 'text-fair', poor: 'text-poor', accent: 'text-accent', muted: 'text-faint' }[tone]
  return (
    <span className={cx('inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider', color)}>
      <span className={cx('h-1.5 w-1.5 rounded-full bg-current', blink && 'status-light')} aria-hidden />
      {children}
    </span>
  )
}

/**
 * Bottom sheet. Rendered into <body> through a portal: an ancestor with a transform or backdrop-filter
 * (like the blurred top bar) would otherwise become its containing block and push it off-screen.
 * Slides up/down, closes on backdrop tap, Escape, or a downward swipe on its handle.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  const [drag, setDrag] = useState(0)
  const [dragging, setDragging] = useState(false)
  const startY = useRef<number | null>(null)
  const lastMove = useRef<{ y: number; t: number } | null>(null)
  const velocity = useRef(0)

  useEffect(() => {
    if (open) {
      setMounted(true)
      setClosing(false)
      setDrag(0)
      return
    }
    if (!mounted) return
    setClosing(true)
    const t = setTimeout(() => {
      setMounted(false)
      setClosing(false)
      setDrag(0)
    }, 230)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!mounted) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mounted, onClose])

  if (!mounted) return null

  const onPointerDown = (e: React.PointerEvent) => {
    startY.current = e.clientY
    lastMove.current = { y: e.clientY, t: e.timeStamp }
    velocity.current = 0
    setDragging(true)
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (startY.current == null) return
    const prev = lastMove.current
    if (prev && e.timeStamp > prev.t) velocity.current = (e.clientY - prev.y) / (e.timeStamp - prev.t)
    lastMove.current = { y: e.clientY, t: e.timeStamp }
    setDrag(Math.max(0, e.clientY - startY.current))
  }
  const onPointerUp = () => {
    if (startY.current == null) return
    startY.current = null
    setDragging(false)
    if (drag > 110 || velocity.current > 0.8) onClose()
    else setDrag(0)
  }

  return createPortal(
    <div
      className={cx('fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-[2px] land:items-center land:p-6', closing ? 'anim-backdrop-out' : 'anim-backdrop-in')}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : undefined}
    >
      <div
        className={cx(
          'pb-safe flex w-full max-w-xl flex-col rounded-t-[22px] border border-b-0 border-line-strong bg-surface shadow-2xl land:max-w-lg land:rounded-[18px] land:border-b',
          closing ? 'anim-sheet-out' : 'anim-sheet-in',
        )}
        style={
          {
            maxHeight: 'min(calc(100dvh - var(--safe-top) - 12px), 900px)',
            transform: drag ? `translateY(${drag}px)` : undefined,
            transition: dragging ? 'none' : 'transform 0.25s var(--ease-out)',
            '--drag': `${drag}px`,
          } as React.CSSProperties
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 cursor-grab touch-none px-4 pt-3" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong land:hidden" aria-hidden />
          <div className="mb-3 flex items-center justify-between land:pt-1">
            <h2 className="font-mono text-[12px] font-semibold uppercase tracking-[0.16em] text-muted">{title}</h2>
            <Button size="sm" variant="ghost" onClick={onClose} onPointerDown={(e) => e.stopPropagation()} aria-label="Close">
              Close
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
