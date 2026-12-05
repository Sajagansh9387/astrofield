import { Pause, Play, RotateCcw, Timer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { KEYS, load, save } from '../lib/storage'
import { Button, Card } from './ui'

interface TimerState {
  startedAt: number | null
  elapsedBefore: number
  done: boolean
}

const TARGET = 20 * 60 * 1000
const STAGES: [number, string][] = [
  [0, 'Cones adapting — avoid any white light, including phone screens.'],
  [5, 'Rods waking up: the Milky Way and 4th-magnitude stars appear.'],
  [10, 'Rhodopsin rebuilding — faint clusters and bright galaxies emerge.'],
  [15, 'Almost there: averted vision now reveals faint fuzzies.'],
  [20, 'Dark adapted (~80%)! Sensitivity keeps rising for another 20–30 min.'],
]

/** 20-minute dark-adaptation countdown; survives tab switches and app restarts. */
export function DarkAdaptTimer() {
  const [st, setSt] = useState<TimerState>(() => load<TimerState>(KEYS.timer, { startedAt: null, elapsedBefore: 0, done: false }))
  const [, force] = useState(0)

  useEffect(() => save(KEYS.timer, st), [st])
  useEffect(() => {
    if (!st.startedAt) return
    const id = setInterval(() => force((x) => x + 1), 1000)
    return () => clearInterval(id)
  }, [st.startedAt])

  const elapsed = Math.min(TARGET, st.elapsedBefore + (st.startedAt ? Date.now() - st.startedAt : 0))
  useEffect(() => {
    if (elapsed >= TARGET && !st.done) {
      setSt({ startedAt: null, elapsedBefore: TARGET, done: true })
      try {
        navigator.vibrate?.([300, 150, 300])
      } catch {
        /* ignore */
      }
    }
  }, [elapsed, st.done])

  const minutes = elapsed / 60000
  const remaining = TARGET - elapsed
  const mm = Math.floor(remaining / 60000)
  const ss = Math.floor((remaining % 60000) / 1000)
  const stage = [...STAGES].reverse().find(([m]) => minutes >= m)?.[1] ?? STAGES[0][1]
  const running = !!st.startedAt
  const size = 112
  const r = 48
  const circ = 2 * Math.PI * r
  const frac = elapsed / TARGET

  return (
    <Card title="Dark-adaptation timer" icon={<Timer size={18} className="text-accent" />}>
      <div className="flex items-center gap-4">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={st.done ? 'anim-pop shrink-0' : 'shrink-0'} role="img" aria-label={`${Math.floor(minutes)} of 20 minutes adapted`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-border)" strokeWidth={10} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-accent)" strokeWidth={10} strokeLinecap="round" strokeDasharray={`${circ * frac} ${circ}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray 1s linear' }} />
          {running && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-accent)" strokeWidth={2} opacity={0.5} className="ring-pulse" />}
          <text x="50%" y="48%" textAnchor="middle" fontSize={22} fontWeight={700} fill="var(--c-text)" fontFamily="var(--font-mono)" className="tabular">
            {st.done ? '20:00' : `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`}
          </text>
          <text x="50%" y="66%" textAnchor="middle" fontSize={10} fill="var(--c-muted)">
            {st.done ? 'adapted' : running ? 'remaining' : 'ready'}
          </text>
        </svg>
        <div className="flex flex-1 flex-col gap-2">
          <p key={stage} className="anim-fade-in text-sm leading-snug text-muted">
            {stage}
          </p>
          <div className="flex gap-2">
            {!st.done && (
              <Button
                variant="solid"
                className="flex-1"
                onClick={() => setSt(running ? { startedAt: null, elapsedBefore: elapsed, done: false } : { startedAt: Date.now(), elapsedBefore: st.elapsedBefore, done: false })}
              >
                {running ? <Pause size={18} /> : <Play size={18} />}
                {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start'}
              </Button>
            )}
            <Button onClick={() => setSt({ startedAt: null, elapsedBefore: 0, done: false })} aria-label="Reset timer" className={st.done ? 'flex-1' : ''}>
              <RotateCcw size={18} />
              {st.done && 'Restart'}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  )
}
