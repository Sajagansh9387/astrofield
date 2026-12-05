import { useApp } from '../state/AppContext'
import { BrandMark } from './BrandMark'
import { TABS } from './nav'
import { cx } from './ui'

/** Phone (portrait) tab bar. */
export function BottomNav() {
  const { tab, setTab } = useApp()
  const index = Math.max(0, TABS.findIndex((t) => t.id === tab))
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/92 backdrop-blur-md land:hidden" aria-label="Main">
      <div className="relative mx-auto grid max-w-3xl" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
        {/* Sliding indicator above the active tab */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 flex justify-center transition-transform duration-500"
          style={{ width: `${100 / TABS.length}%`, transform: `translateX(${index * 100}%)`, transitionTimingFunction: 'var(--ease-spring)' }}
        >
          <span className="h-[2px] w-9 rounded-full bg-accent shadow-[0_0_12px_var(--c-accent)]" />
        </span>
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={cx('relative flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-1 text-[10.5px] font-medium tracking-wide transition-colors duration-300 active:scale-95', active ? 'text-accent' : 'text-muted')}
            >
              <Icon size={21} strokeWidth={active ? 2.2 : 1.7} className={active ? 'anim-pop' : undefined} />
              <span className="max-w-full truncate px-0.5">{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

/** Landscape navigation rail. */
export function NavRail() {
  const { tab, setTab } = useApp()
  const index = Math.max(0, TABS.findIndex((t) => t.id === tab))
  return (
    <nav className="pt-safe z-30 hidden w-[84px] shrink-0 flex-col items-center border-r border-line bg-bg/80 pb-3 land:flex" style={{ paddingLeft: 'var(--safe-left)' }} aria-label="Main">
      <div className="flex h-[60px] items-center justify-center" title="AstroField">
        <BrandMark size={30} />
      </div>
      <div className="relative mt-2 flex w-full flex-col gap-1 px-2">
        <span
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 h-[60px] w-[3px] rounded-r-full bg-accent shadow-[0_0_12px_var(--c-accent)] transition-transform duration-500"
          style={{ transform: `translateY(${index * 64}px)`, transitionTimingFunction: 'var(--ease-spring)' }}
        />
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'flex h-[60px] w-full flex-col items-center justify-center gap-1 rounded-xl text-[10.5px] font-medium tracking-wide transition-colors duration-300 active:scale-95',
                active ? 'tint-accent text-accent' : 'text-muted hover:text-ink',
              )}
            >
              <Icon size={21} strokeWidth={active ? 2.2 : 1.7} />
              {label}
            </button>
          )
        })}
      </div>
      <div className="mt-auto font-mono text-[9px] tracking-[0.2em] text-faint">ASTRO·FIELD</div>
    </nav>
  )
}
