import { useEffect, useRef } from 'react'
import { BottomNav, NavRail } from './components/BottomNav'
import { TAB_ORDER } from './components/nav'
import { TopBar } from './components/TopBar'
import { UpdateBanner } from './components/UpdateBanner'
import { initAppUpdater } from './services/appUpdater'
import { AppProvider, useApp } from './state/AppContext'
import { EventsTab } from './tabs/EventsTab'
import { LogbookTab } from './tabs/LogbookTab'
import { ProgressTab } from './tabs/ProgressTab'
import { SkyMapTab } from './tabs/SkyMapTab'
import { SolarTab } from './tabs/SolarTab'
import { TonightTab } from './tabs/TonightTab'

function Shell() {
  const { tab, settings } = useApp()
  // Slide the new tab in from the side the user is moving towards.
  const prevTab = useRef(tab)
  const direction = useRef<'left' | 'right'>('right')
  if (prevTab.current !== tab) {
    direction.current = TAB_ORDER.indexOf(tab) >= TAB_ORDER.indexOf(prevTab.current) ? 'right' : 'left'
    prevTab.current = tab
  }

  // Mark this bundle healthy (rollback protection) and start update checks.
  useEffect(() => {
    void initAppUpdater(settings.updateManifestUrl)
  }, [])

  // Scroll to top on tab change.
  useEffect(() => {
    document.getElementById('main-scroll')?.scrollTo({ top: 0 })
  }, [tab])

  return (
    <div className="space-bg flex h-dvh w-full overflow-x-clip text-ink">
      <NavRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <UpdateBanner />
        <main id="main-scroll" className="flex-1 overflow-y-auto overscroll-contain">
          <div
            key={tab}
            className={`mx-auto max-w-3xl px-4 pb-28 pt-4 land:max-w-[1760px] land:px-5 land:pb-8 land:pt-5 ${direction.current === 'right' ? 'anim-tab-right' : 'anim-tab-left'}`}
          >
            {tab === 'tonight' && <TonightTab />}
            {tab === 'events' && <EventsTab />}
            {tab === 'sky' && <SkyMapTab />}
            {tab === 'solar' && <SolarTab />}
            {tab === 'log' && <LogbookTab />}
            {tab === 'progress' && <ProgressTab />}
          </div>
        </main>
        <BottomNav />
      </div>
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
