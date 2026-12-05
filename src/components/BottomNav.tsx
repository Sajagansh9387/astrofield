import { CalendarDays, Compass, NotebookPen, Sparkles, Trophy } from 'lucide-react'
import { useApp } from '../state/AppContext'
import type { TabId } from '../types'
import { cx } from './ui'

const TABS: { id: TabId; label: string; icon: typeof Sparkles }[] = [
  { id: 'tonight', label: 'Tonight', icon: Sparkles },
  { id: 'events', label: 'Events', icon: CalendarDays },
  { id: 'sky', label: 'Sky Map', icon: Compass },
  { id: 'log', label: 'Logbook', icon: NotebookPen },
  { id: 'progress', label: 'Progress', icon: Trophy },
]

export function BottomNav() {
  const { tab, setTab } = useApp()
  const index = Math.max(0, TABS.findIndex((t) => t.id === tab))
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur" aria-label="Main">
      <div className="relative mx-auto grid max-w-3xl grid-cols-5">
        {/* Sliding highlight behind the active tab */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-2 left-0 flex w-1/5 justify-center transition-transform duration-500"
          style={{ transform: `translateX(${index * 100}%)`, transitionTimingFunction: 'var(--ease-spring)' }}
        >
          <span className="h-8 w-14 rounded-full bg-surface-2" />
        </span>
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={cx('relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-300 active:scale-95', active ? 'text-accent' : 'text-muted')}
            >
              <span className="flex h-8 w-14 items-center justify-center">
                <Icon size={22} strokeWidth={active ? 2.4 : 1.8} className={active ? 'anim-pop' : undefined} />
              </span>
              {label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
