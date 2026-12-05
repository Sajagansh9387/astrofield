import { Binoculars, ChevronDown, Eye, LocateFixed, MapPin, Minus, Plus, Telescope } from 'lucide-react'
import { useState } from 'react'
import { revealThemeChange } from '../lib/motion'
import { useApp } from '../state/AppContext'
import type { Gear } from '../types'
import { Segmented, cx } from './ui'
import { LocationSheet } from './LocationSheet'

// On narrow phones (< 380 px) only the icons show; the text stays available to screen readers.
const gearLabel = (t: string) => <span className="max-[379px]:sr-only">{t}</span>
const GEAR_OPTIONS: { value: Gear; label: React.ReactNode; icon: React.ReactNode }[] = [
  { value: 'naked', label: gearLabel('Eye'), icon: <Eye size={16} /> },
  { value: 'binoculars', label: gearLabel('Binos'), icon: <Binoculars size={16} /> },
  { value: 'telescope', label: gearLabel('Scope'), icon: <Telescope size={16} /> },
]

/** Persistent field bar: location, GPS, gear, Bortle class and the red-light toggle. */
export function TopBar() {
  const { location, settings, updateSettings, bortle, useGps } = useApp()
  const [sheet, setSheet] = useState(false)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [gpsError, setGpsError] = useState<string | null>(null)

  const setBortle = (b: number) => updateSettings({ bortleOverride: Math.max(1, Math.min(9, b)) })

  const onGps = async () => {
    setGpsBusy(true)
    setGpsError(null)
    const err = await useGps()
    setGpsBusy(false)
    if (err) setGpsError(err)
  }

  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSheet(true)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-left active:scale-[0.99]"
            aria-label="Change location"
          >
            <MapPin size={18} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold leading-tight">{location.name}</span>
              <span className="tabular block text-xs text-muted">
                {location.lat.toFixed(3)}°, {location.lon.toFixed(3)}°
              </span>
            </span>
            <ChevronDown size={18} className="shrink-0 text-muted" />
          </button>
          <button
            type="button"
            onClick={onGps}
            disabled={gpsBusy}
            className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink active:scale-95', gpsBusy && 'animate-pulse-soft')}
            aria-label="Use GPS location"
          >
            <LocateFixed size={20} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const next = !settings.redMode
              revealThemeChange(r.left + r.width / 2, r.top + r.height / 2, () => {
                document.documentElement.classList.toggle('theme-redlight', next)
                updateSettings({ redMode: next })
              })
            }}
            aria-pressed={settings.redMode}
            aria-label="Red-light night mode"
            className={cx(
              'flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold active:scale-95',
              settings.redMode ? 'border-accent bg-accent text-accent-ink' : 'border-[#7f1d1d] bg-[#1a0303] text-[#ff4d4d]',
            )}
          >
            <span className="h-3 w-3 rounded-full bg-current" aria-hidden />
            Red
          </button>
        </div>
        <div className="flex items-center gap-2">
          <Segmented<Gear> className="min-w-0 flex-1" value={settings.gear} options={GEAR_OPTIONS} onChange={(g) => updateSettings({ gear: g })} />
          <div className="flex shrink-0 items-center rounded-xl border border-line bg-surface-2 p-1" aria-label="Bortle class">
            <button type="button" className="flex h-10 w-9 items-center justify-center rounded-lg text-muted transition active:scale-90 active:bg-surface max-[379px]:w-8" onClick={() => setBortle(bortle - 1)} aria-label="Darker sky (lower Bortle)">
              <Minus size={16} />
            </button>
            <div className="w-12 text-center leading-none max-[379px]:w-10">
              <div className="text-[10px] uppercase tracking-wide text-muted">Bortle</div>
              <div className="tabular text-lg font-bold">{bortle}</div>
            </div>
            <button type="button" className="flex h-10 w-9 items-center justify-center rounded-lg text-muted transition active:scale-90 active:bg-surface max-[379px]:w-8" onClick={() => setBortle(bortle + 1)} aria-label="Brighter sky (higher Bortle)">
              <Plus size={16} />
            </button>
          </div>
        </div>
        {gpsError && (
          <button type="button" onClick={() => setGpsError(null)} className="rounded-lg border border-danger px-3 py-1.5 text-left text-xs text-danger">
            GPS: {gpsError} (tap to dismiss)
          </button>
        )}
      </div>
      <LocationSheet open={sheet} onClose={() => setSheet(false)} />
    </header>
  )
}
