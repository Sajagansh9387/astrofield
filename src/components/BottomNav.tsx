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
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur" aria-label="Main">
      <div className="mx-auto grid max-w-3xl grid-cols-5">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-current={tab === id ? 'page' : undefined}
            className={cx('flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', tab === id ? 'text-accent' : 'text-muted')}
          >
            <span className={cx('flex h-8 w-14 items-center justify-center rounded-full', tab === id && 'bg-surface-2')}>
              <Icon size={22} strokeWidth={tab === id ? 2.4 : 1.8} />
            </span>
            {label}
          </button>
        ))}
      </div>
    </nav>
  )
}
