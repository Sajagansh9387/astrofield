import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ScoreLabel, Verdict } from '../types'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function Card({ children, className, title, icon, action }: { children: ReactNode; className?: string; title?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-surface p-4', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
            {icon}
            {title}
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
        'inline-flex select-none items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[0.97] disabled:opacity-40',
        size === 'sm' && 'min-h-9 px-3 text-sm',
        size === 'md' && 'min-h-11 px-4 text-[15px]',
        size === 'lg' && 'min-h-14 px-5 text-base',
        variant === 'solid' && 'bg-accent text-accent-ink',
        variant === 'soft' && 'border border-line bg-surface-2 text-ink',
        variant === 'ghost' && 'text-muted',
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
        'min-h-10 shrink-0 rounded-full border px-3.5 text-sm font-medium transition active:scale-[0.97]',
        active ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface-2 text-muted',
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
    <div role="radiogroup" className={cx('relative flex rounded-xl border border-line bg-surface-2 p-1', className)}>
      {/* Pill that slides to the selected option */}
      {index >= 0 && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg bg-accent transition-transform duration-300"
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
            'relative flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-[color,transform] duration-300 active:scale-[0.96]',
            value === o.value ? 'text-accent-ink' : 'text-muted',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export const SCORE_CLASSES: Record<ScoreLabel, { text: string; bg: string; border: string; stroke: string }> = {
  Prime: { text: 'text-prime', bg: 'bg-prime', border: 'border-prime', stroke: 'var(--c-prime)' },
  Good: { text: 'text-good', bg: 'bg-good', border: 'border-good', stroke: 'var(--c-good)' },
  Fair: { text: 'text-fair', bg: 'bg-fair', border: 'border-fair', stroke: 'var(--c-fair)' },
  Poor: { text: 'text-poor', bg: 'bg-poor', border: 'border-poor', stroke: 'var(--c-poor)' },
}

/** Status badge: colour + always a text label (never colour alone). */
export function ScoreBadge({ label, score, className }: { label: ScoreLabel; score?: number; className?: string }) {
  const c = SCORE_CLASSES[label]
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold', c.border, c.text, className)}>
      <span className={cx('h-2 w-2 rounded-full', c.bg)} aria-hidden />
      {score != null && <span className="tabular">{score}</span>}
      {label}
    </span>
  )
}

const VERDICT_STYLE: Record<Verdict, string> = {
  'Visible Tonight': 'border-prime text-prime',
  Visible: 'border-good text-good',
  'Low Horizon': 'border-fair text-fair',
  'Moonlight Washout': 'border-fair text-fair',
  'Below Horizon': 'border-poor text-poor',
  'Not Visible Here': 'border-poor text-poor',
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
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold', VERDICT_STYLE[verdict])}>
      <span aria-hidden>{VERDICT_GLYPH[verdict]}</span>
      {verdict}
    </span>
  )
}

export function Stat({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2 px-3 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className="tabular text-lg font-semibold leading-tight text-ink">{value}</div>
      {sub && <div className="text-xs text-faint">{sub}</div>}
    </div>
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
      className={cx('fixed inset-0 z-50 flex items-end justify-center bg-black/70', closing ? 'anim-backdrop-out' : 'anim-backdrop-in')}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : undefined}
    >
      <div
        className={cx(
          'pb-safe flex w-full max-w-xl flex-col rounded-t-3xl border border-b-0 border-line bg-surface shadow-2xl',
          closing ? 'anim-sheet-out' : 'anim-sheet-in',
        )}
        style={
          {
            maxHeight: 'calc(100dvh - var(--safe-top) - 12px)',
            transform: drag ? `translateY(${drag}px)` : undefined,
            transition: dragging ? 'none' : 'transform 0.25s var(--ease-out)',
            '--drag': `${drag}px`,
          } as React.CSSProperties
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 cursor-grab touch-none px-4 pt-3" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line" aria-hidden />
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{title}</h2>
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
