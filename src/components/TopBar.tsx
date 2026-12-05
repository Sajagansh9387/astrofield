import { Binoculars, ChevronDown, Eye, LocateFixed, MapPin, Minus, Plus, Telescope } from 'lucide-react'
import { useState } from 'react'
import { revealThemeChange } from '../lib/motion'
import { useApp } from '../state/AppContext'
import type { Gear } from '../types'
import { MissionClock } from './MissionClock'
import { Segmented, cx } from './ui'
import { LocationSheet } from './LocationSheet'

// Narrow phones (< 380 px) and mid-size landscape screens show only the icons; screen readers still get the text.
const gearLabel = (t: string) => <span className="max-[379px]:sr-only land:max-[1099px]:sr-only">{t}</span>
const GEAR_OPTIONS: { value: Gear; label: React.ReactNode; icon: React.ReactNode }[] = [
  { value: 'naked', label: gearLabel('Eye'), icon: <Eye size={16} /> },
  { value: 'binoculars', label: gearLabel('Binos'), icon: <Binoculars size={16} /> },
  { value: 'telescope', label: gearLabel('Scope'), icon: <Telescope size={16} /> },
]

/** Persistent field bar: site, GPS, gear, Bortle class, mission clock and the red-light toggle. */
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

  const site = (
    <button
      type="button"
      onClick={() => setSheet(true)}
      className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[11px] border border-line bg-surface px-3 text-left transition-colors hover:border-line-strong active:scale-[0.99] land:max-w-[380px]"
      aria-label="Change location"
    >
      <MapPin size={17} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold leading-tight">{location.name}</span>
        <span className="mono block text-[11px] text-muted">
          {Math.abs(location.lat).toFixed(3)}°{location.lat >= 0 ? 'N' : 'S'} {Math.abs(location.lon).toFixed(3)}°{location.lon >= 0 ? 'E' : 'W'}
        </span>
      </span>
      <ChevronDown size={16} className="shrink-0 text-muted" />
    </button>
  )
  const gps = (
    <button
      type="button"
      onClick={onGps}
      disabled={gpsBusy}
      className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-[11px] border border-line bg-surface text-ink transition-colors hover:border-line-strong active:scale-95', gpsBusy && 'animate-pulse-soft')}
      aria-label="Use GPS location"
    >
      <LocateFixed size={19} />
    </button>
  )
  const red = (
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
        'flex h-11 shrink-0 items-center gap-2 rounded-[11px] border px-3 font-mono text-[12px] font-semibold uppercase tracking-[0.12em] active:scale-95',
        settings.redMode ? 'border-accent bg-accent text-accent-ink' : 'border-[#5c1010] bg-[#140303] text-[#ff4d4d]',
      )}
    >
      <span className={cx('h-2.5 w-2.5 rounded-full bg-current', !settings.redMode && 'shadow-[0_0_8px_#ff3333]')} aria-hidden />
      Red
    </button>
  )
  const gear = <Segmented<Gear> className="min-w-0 flex-1 land:w-[300px] land:flex-none land:max-[1099px]:w-[170px]" value={settings.gear} options={GEAR_OPTIONS} onChange={(g) => updateSettings({ gear: g })} />
  const bortleStepper = (
    <div className="flex shrink-0 items-center rounded-[11px] border border-line bg-surface-2 p-1" aria-label="Bortle class">
      <button type="button" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:text-ink active:scale-90 active:bg-surface max-[379px]:w-8" onClick={() => setBortle(bortle - 1)} aria-label="Darker sky (lower Bortle)">
        <Minus size={15} />
      </button>
      <div className="w-12 text-center leading-none max-[379px]:w-10">
        <div className="label !text-[9px] !tracking-[0.14em]">Bortle</div>
        <div className="mono mt-0.5 text-[17px] font-bold">{bortle}</div>
      </div>
      <button type="button" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:text-ink active:scale-90 active:bg-surface max-[379px]:w-8" onClick={() => setBortle(bortle + 1)} aria-label="Brighter sky (higher Bortle)">
        <Plus size={15} />
      </button>
    </div>
  )

  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-line bg-bg/88 backdrop-blur-md">
      {/* Phone portrait: two rows */}
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-3 py-2 land:hidden">
        <div className="flex items-center gap-2">
          {site}
          {gps}
          {red}
        </div>
        <div className="flex items-center gap-2">
          {gear}
          {bortleStepper}
        </div>
      </div>
      {/* Landscape: one row with the mission clock */}
      <div className="hidden h-[60px] items-center gap-2 px-4 land:flex">
        {site}
        {gps}
        {gear}
        {bortleStepper}
        <div className="flex min-w-0 flex-1 justify-end">
          <MissionClock className="hidden land-xl:flex" />
        </div>
        {red}
      </div>
      {gpsError && (
        <button type="button" onClick={() => setGpsError(null)} className="mx-3 mb-2 rounded-lg border border-danger px-3 py-1.5 text-left text-xs text-danger">
          GPS: {gpsError} (tap to dismiss)
        </button>
      )}
      <LocationSheet open={sheet} onClose={() => setSheet(false)} />
    </header>
  )
}
