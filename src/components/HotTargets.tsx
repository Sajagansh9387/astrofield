import { ArrowUp, Check, ChevronDown, Clock, Compass, Flame, Map, Moon, Plus } from 'lucide-react'
import { useState } from 'react'
import type { RankedTarget } from '../lib/targets'
import { useApp } from '../state/AppContext'
import type { Gear } from '../types'
import { Button, Card, cx } from './ui'

const GEAR_NAME: Record<Gear, string> = { naked: 'Naked eye', binoculars: 'Binoculars', telescope: 'Telescope' }

/** "Tonight's Hot Thing to Observe" — #1 target plus two runner-ups with field instructions. */
export function HotTargets({ hot }: { hot: RankedTarget[] }) {
  if (hot.length === 0) {
    return (
      <Card title="Tonight's hot targets" icon={<Flame size={18} className="text-accent" />}>
        <p className="text-sm text-muted">Nothing well placed for this night with your gear and sky — try binoculars or a darker site, or pick another night above.</p>
      </Card>
    )
  }
  const [first, ...rest] = hot
  return (
    <section className="stagger flex flex-col gap-3">
      <h2 className="flex items-center gap-2 px-1 text-[15px] font-semibold">
        <Flame size={18} className="text-accent" /> Tonight's hot thing to observe
      </h2>
      <TargetCard t={first} rank={1} defaultOpen />
      {rest.map((t, i) => (
        <TargetCard key={t.id} t={t} rank={i + 2} />
      ))}
    </section>
  )
}

function TargetCard({ t, rank, defaultOpen = false }: { t: RankedTarget; rank: number; defaultOpen?: boolean }) {
  const { gear, fmt, setTab, setSkyFocus, quickLog, log, selectedKey, location } = useApp()
  const [open, setOpen] = useState(defaultOpen)
  // Details are rendered on first open and then kept, so closing can animate.
  const [rendered, setRendered] = useState(defaultOpen)
  const spotted = log.some((e) => e.date === selectedKey && e.location === location.name && e.targets_spotted.includes(t.id === 'Moon' ? 'Moon' : t.id))
  const gears: Gear[] = [gear, ...(['naked', 'binoculars', 'telescope'] as Gear[]).filter((g) => g !== gear)]
  return (
    <article className={cx('rounded-2xl border bg-surface', rank === 1 ? 'border-accent' : 'border-line')}>
      <button type="button" className="flex w-full items-start gap-3 p-4 text-left" onClick={() => {
          setRendered(true)
          setOpen(!open)
        }}
        aria-expanded={open}
      >
        <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-bold', rank === 1 ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink')}>#{rank}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold leading-tight">{t.name}</span>
          <span className="block text-sm text-muted">
            {t.type}
            {t.con ? ` in ${t.con}` : ''}
            {t.mag != null && t.kind !== 'moon' ? ` · mag ${t.mag.toFixed(1)}` : ''}
            {t.extra ? ` · ${t.extra}` : ''}
          </span>
        </span>
        <span className="text-right">
          <span className="tabular block text-xl font-bold leading-none">{t.score}</span>
          <span className="text-[10px] uppercase tracking-wide text-muted">score</span>
          <ChevronDown size={16} className={cx('mt-1 ml-auto block text-muted transition-transform duration-300', open && 'rotate-180')} aria-hidden />
        </span>
      </button>
      <div className="grid grid-cols-4 gap-1 border-t border-line px-2 py-2 text-center">
        <Fact icon={<Clock size={14} />} label="Peak" value={fmt(t.peakTime)} />
        <Fact icon={<Compass size={14} />} label={t.kind === 'meteor' ? 'Radiant' : 'Direction'} value={t.direction} />
        <Fact icon={<ArrowUp size={14} />} label="Altitude" value={`${Math.round(t.peakAlt)}° up`} />
        <Fact icon={<Moon size={14} />} label="From Moon" value={t.kind === 'moon' ? '—' : t.moonSep != null ? `${Math.round(t.moonSep)}°` : t.moonUpAtPeak ? 'Moon up' : 'Moon down'} />
      </div>
      <div className="expander" data-open={open} aria-hidden={!open}>
        <div>
        {rendered && (
        <div className="flex flex-col gap-4 border-t border-line p-4">
          <div className="flex flex-wrap gap-1.5">
            {t.reasons.map((r) => (
              <span key={r} className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">
                {r}
              </span>
            ))}
            <span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">{t.difficulty}</span>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">What it looks like</h3>
            <ul className="flex flex-col gap-1.5">
              {gears.map((g) => (
                <li key={g} className={cx('rounded-xl px-3 py-2 text-sm leading-snug', g === gear ? 'border border-accent bg-surface-2' : 'text-muted')}>
                  <span className="font-semibold text-ink">{GEAR_NAME[g]}: </span>
                  {t.looks[g]}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">How to find it</h3>
            <ol className="stagger stagger-fast flex flex-col gap-2">
              {t.steps.map((s, i) => (
                <li key={i} className="flex gap-2 text-sm leading-snug">
                  <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-bold text-accent">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </div>
          {t.visibleFrom && t.visibleTo && (
            <p className="text-xs text-muted">
              {t.kind === 'meteor' ? 'Worthwhile' : 'Above 20°'} from {fmt(t.visibleFrom)} to {fmt(t.visibleTo)}.
            </p>
          )}
          <div className="flex gap-2">
            <Button
              className="flex-1"
              onClick={() => {
                setSkyFocus(t.id)
                setTab('sky')
              }}
            >
              <Map size={18} /> Sky map
            </Button>
            <Button className="flex-1" variant={spotted ? 'soft' : 'solid'} onClick={() => quickLog(t.id === 'Moon' ? 'Moon' : t.id)} disabled={spotted}>
              {spotted ? <Check size={18} className="anim-pop" /> : <Plus size={18} />}
              {spotted ? 'Logged' : 'Spotted it'}
            </Button>
          </div>
        </div>
        )}
        </div>
      </div>
    </article>
  )
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-lg px-1 py-1">
      <span className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted">
        {icon}
        {label}
      </span>
      <span className="tabular text-sm font-semibold leading-tight">{value}</span>
    </div>
  )
}
