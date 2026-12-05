import { CalendarDays, Compass, NotebookPen, Orbit, Sparkles, Trophy } from 'lucide-react'
import type { TabId } from '../types'

export const TABS: { id: TabId; label: string; icon: typeof Sparkles }[] = [
  { id: 'tonight', label: 'Tonight', icon: Sparkles },
  { id: 'events', label: 'Events', icon: CalendarDays },
  { id: 'sky', label: 'Sky Map', icon: Compass },
  { id: 'solar', label: 'Planets', icon: Orbit },
  { id: 'log', label: 'Logbook', icon: NotebookPen },
  { id: 'progress', label: 'Progress', icon: Trophy },
]
export const TAB_ORDER: TabId[] = TABS.map((t) => t.id)
