import { useEffect } from 'react'
import { BottomNav } from './components/BottomNav'
import { TopBar } from './components/TopBar'
import { UpdateBanner } from './components/UpdateBanner'
import { initAppUpdater } from './services/appUpdater'
import { AppProvider, useApp } from './state/AppContext'
import { EventsTab } from './tabs/EventsTab'
import { LogbookTab } from './tabs/LogbookTab'
import { ProgressTab } from './tabs/ProgressTab'
import { SkyMapTab } from './tabs/SkyMapTab'
import { TonightTab } from './tabs/TonightTab'

function Shell() {
  const { tab, settings } = useApp()

  // Mark this bundle healthy (rollback protection) and start update checks.
  useEffect(() => {
    void initAppUpdater(settings.updateManifestUrl)
  }, [])

  // Scroll to top on tab change.
  useEffect(() => {
    document.getElementById('main-scroll')?.scrollTo({ top: 0 })
  }, [tab])

  return (
    <div className="flex h-dvh flex-col bg-bg text-ink">
      <TopBar />
      <UpdateBanner />
      <main id="main-scroll" className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-3xl px-4 pb-28 pt-4">
          {tab === 'tonight' && <TonightTab />}
          {tab === 'events' && <EventsTab />}
          {tab === 'sky' && <SkyMapTab />}
          {tab === 'log' && <LogbookTab />}
          {tab === 'progress' && <ProgressTab />}
        </div>
      </main>
      <BottomNav />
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
