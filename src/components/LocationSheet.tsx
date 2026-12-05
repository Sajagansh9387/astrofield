import { Check, LocateFixed, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../state/AppContext'
import { Button, Sheet, cx } from './ui'

export function LocationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locations, location, setLocation, addCustomLocation, removeCustomLocation, useGps } = useApp()
  const [name, setName] = useState('')
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [bortle, setBortle] = useState('5')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const add = () => {
    const la = Number(lat)
    const lo = Number(lon)
    const b = Number(bortle)
    if (!Number.isFinite(la) || la < -90 || la > 90) return setError('Latitude must be between −90 and 90')
    if (!Number.isFinite(lo) || lo < -180 || lo > 180) return setError('Longitude must be between −180 and 180')
    if (!Number.isInteger(b) || b < 1 || b > 9) return setError('Bortle class must be 1–9')
    addCustomLocation({ name: name.trim() || `Site ${la.toFixed(2)}, ${lo.toFixed(2)}`, lat: la, lon: lo, bortle: b })
    setName('')
    setLat('')
    setLon('')
    setError(null)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title="Observing location">
      <ul className="stagger stagger-fast flex flex-col gap-2">
        {locations.map((l) => (
          <li key={l.id} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLocation(l.id)
                onClose()
              }}
              className={cx('flex min-h-14 flex-1 items-center gap-3 rounded-xl border px-3 text-left transition active:scale-[0.98]', l.id === location.id ? 'border-accent bg-surface-2' : 'border-line')}
            >
              <span className="flex h-6 w-6 items-center justify-center">{l.id === location.id && <Check size={18} className="anim-pop text-accent" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{l.name}</span>
                <span className="mono block text-[11px] text-muted">
                  {l.lat.toFixed(4)}, {l.lon.toFixed(4)} · Bortle {l.bortle} · {l.kind === 'preset' ? 'Preset' : l.kind === 'gps' ? 'GPS' : 'Custom'}
                </span>
              </span>
            </button>
            {l.kind !== 'preset' && (
              <button type="button" onClick={() => removeCustomLocation(l.id)} className="flex h-14 w-12 items-center justify-center rounded-xl border border-line text-muted" aria-label={`Delete ${l.name}`}>
                <Trash2 size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <Button
        className="mt-3 w-full"
        size="lg"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          const err = await useGps()
          setBusy(false)
          if (err) setError(err)
          else onClose()
        }}
      >
        <LocateFixed size={18} /> {busy ? 'Getting GPS fix…' : 'Use my GPS position'}
      </Button>
      <div className="mt-5 rounded-xl border border-line bg-surface-2 p-3">
        <h3 className="mb-2 font-semibold">Add custom site</h3>
        <div className="grid grid-cols-2 gap-2">
          <input className="col-span-2 min-h-11 px-3" placeholder="Name (e.g. Hilltop)" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="min-h-11 px-3" inputMode="decimal" placeholder="Latitude" value={lat} onChange={(e) => setLat(e.target.value)} />
          <input className="min-h-11 px-3" inputMode="decimal" placeholder="Longitude" value={lon} onChange={(e) => setLon(e.target.value)} />
          <label className="col-span-2 flex items-center justify-between gap-3 text-sm text-muted">
            Bortle class (1 = pristine, 9 = city centre)
            <select className="min-h-11 px-3" value={bortle} onChange={(e) => setBortle(e.target.value)}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        <Button variant="solid" className="mt-3 w-full" onClick={add}>
          Save & use this site
        </Button>
      </div>
    </Sheet>
  )
}
