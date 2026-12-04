import type { ButtonHTMLAttributes, ReactNode } from 'react'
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
  return (
    <div role="radiogroup" className={cx('flex rounded-xl border border-line bg-surface-2 p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition',
            value === o.value ? 'bg-accent text-accent-ink' : 'text-muted',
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

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70" onClick={onClose} role="dialog" aria-modal="true">
      <div className="pb-safe max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-line bg-surface p-4" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            Close
          </Button>
        </div>
        {children}
      </div>
    </div>
  )
}
