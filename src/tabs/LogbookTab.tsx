import { Binoculars, Eye, FileJson, FileSpreadsheet, FileText, Pencil, Plus, Save, Telescope, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Card, Chip, ScoreBadge, Segmented, Stat } from '../components/ui'
import { PLANETS } from '../lib/astro'
import { logToCsv, logToJson, logToMarkdown, shareTextFile } from '../lib/export'
import { useApp } from '../state/AppContext'
import { scoreLabel } from '../services/weatherForecastService'
import type { Gear, LogEntry } from '../types'

const SEEING_TAGS = ['Steady seeing', 'Twinkly / turbulent', 'Very transparent', 'Hazy', 'Dew on optics', 'Breezy', 'Light dome on horizon', 'Milky Way visible']

interface Draft {
  id?: string
  date: string
  location: string
  sky_score: number
  targets_spotted: string[]
  gear_used: Gear
  seeing_notes: string
}

export function LogbookTab() {
  const { log, saveLogEntry, deleteLogEntry, selectedKey, selectedNight, location, gear, db } = useApp()
  const blank = (): Draft => ({ date: selectedKey, location: location.name, sky_score: selectedNight?.score ?? 50, targets_spotted: [], gear_used: gear, seeing_notes: '' })
  const [draft, setDraft] = useState<Draft>(blank)
  const [formOpen, setFormOpen] = useState(false)
  const [targetInput, setTargetInput] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const suggestions = useMemo(() => {
    const q = targetInput.trim().toLowerCase()
    if (!q) return []
    const qId = q.replace(/\s+/g, '')
    const pool = ['Moon', ...PLANETS, ...db.deepSky.map((o) => o.id)]
    const names = new Map(db.deepSky.map((o) => [o.id, o.name]))
    const caldwell = new Map(db.deepSky.filter((o) => o.caldwell).map((o) => [o.id, o.caldwell!.map((n) => `c${n}`)]))
    // Exact id first, then ids starting with the text, then name / Caldwell-number matches.
    const rank = (id: string) => {
      const l = id.toLowerCase()
      if (l === qId || caldwell.get(id)?.includes(qId)) return 0
      if (l.startsWith(qId)) return 1
      if ((names.get(id) ?? '').toLowerCase().includes(q)) return 2
      return caldwell.get(id)?.some((c) => c.startsWith(qId)) ? 3 : 9
    }
    return pool
      .map((id) => ({ id, r: rank(id) }))
      .filter((x) => x.r < 9)
      .sort((a, b) => a.r - b.r || a.id.length - b.id.length)
      .slice(0, 8)
      .map(({ id }) => ({ id, name: names.get(id) }))
  }, [targetInput, db.deepSky])

  const addTarget = (t: string) => {
    const v = t.trim()
    if (!v || draft.targets_spotted.includes(v)) return
    setDraft({ ...draft, targets_spotted: [...draft.targets_spotted, v] })
    setTargetInput('')
  }

  const submit = () => {
    if (!draft.date) return setMsg('Pick a date')
    saveLogEntry({ ...draft, location: draft.location.trim() || location.name })
    setDraft(blank())
    setFormOpen(false)
    setMsg('Entry saved')
  }

  const edit = (e: LogEntry) => {
    setDraft({ id: e.id, date: e.date, location: e.location, sky_score: e.sky_score, targets_spotted: e.targets_spotted, gear_used: e.gear_used, seeing_notes: e.seeing_notes })
    setFormOpen(true)
    window.scrollTo({ top: 0 })
  }

  const exportAs = async (kind: 'csv' | 'md' | 'json') => {
    if (log.length === 0) return setMsg('Nothing to export yet')
    const stamp = new Date().toISOString().slice(0, 10)
    try {
      const r =
        kind === 'csv'
          ? await shareTextFile(`astrofield-log-${stamp}.csv`, logToCsv(log), 'text/csv')
          : kind === 'md'
            ? await shareTextFile(`astrofield-log-${stamp}.md`, logToMarkdown(log), 'text/markdown')
            : await shareTextFile(`astrofield-log-${stamp}.json`, logToJson(log), 'application/json')
      setMsg(r)
    } catch (err) {
      setMsg(`Export failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <div className="flex flex-col gap-4 land:grid land:grid-cols-[minmax(380px,480px)_minmax(0,1fr)] land:items-start land:gap-5">
      <div className="stagger flex flex-col gap-4">
      {!formOpen ? (
        <Button size="lg" variant="solid" onClick={() => { setDraft(blank()); setFormOpen(true) }}>
          <Plus size={20} /> New log entry
        </Button>
      ) : (
        <Card title={draft.id ? 'Edit entry' : 'Quick field log'} action={<Button size="sm" variant="ghost" onClick={() => setFormOpen(false)} aria-label="Close form"><X size={18} /></Button>}>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs text-muted">
              Date
              <input type="date" className="min-h-12 px-3 text-base" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Sky score: <span className="text-base font-semibold text-ink">{draft.sky_score} · {scoreLabel(draft.sky_score)}</span>
              <input type="range" min={0} max={100} className="h-12" value={draft.sky_score} onChange={(e) => setDraft({ ...draft, sky_score: Number(e.target.value) })} />
            </label>
            <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
              Location
              <input className="min-h-12 px-3 text-base" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} />
            </label>
            <div className="col-span-2 flex flex-col gap-1 text-xs text-muted">
              Gear used
              <Segmented<Gear>
                value={draft.gear_used}
                onChange={(g) => setDraft({ ...draft, gear_used: g })}
                options={[
                  { value: 'naked', label: 'Eye', icon: <Eye size={16} /> },
                  { value: 'binoculars', label: 'Binos', icon: <Binoculars size={16} /> },
                  { value: 'telescope', label: 'Scope', icon: <Telescope size={16} /> },
                ]}
              />
            </div>
            <div className="col-span-2 flex flex-col gap-1 text-xs text-muted">
              Targets spotted
              <div className="flex flex-wrap gap-1.5">
                {draft.targets_spotted.map((t) => (
                  <button key={t} type="button" className="anim-pop flex min-h-9 items-center gap-1 rounded-full border border-accent px-3 text-sm text-ink" onClick={() => setDraft({ ...draft, targets_spotted: draft.targets_spotted.filter((x) => x !== t) })}>
                    {t} <X size={14} />
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  className="min-h-12 flex-1 px-3 text-base"
                  placeholder="Type M42, Jupiter, Orion Nebula…"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addTarget(suggestions[0]?.id ?? targetInput)
                    }
                  }}
                />
                <Button onClick={() => addTarget(suggestions[0]?.id ?? targetInput)} aria-label="Add target">
                  <Plus size={18} />
                </Button>
              </div>
              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((s) => (
                    <Chip key={s.id} onClick={() => addTarget(s.id)}>
                      {s.id}
                      {s.name && s.name !== s.id ? ` · ${s.name}` : ''}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
            <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
              Seeing & conditions notes
              <textarea rows={3} className="px-3 py-2 text-base" value={draft.seeing_notes} onChange={(e) => setDraft({ ...draft, seeing_notes: e.target.value })} placeholder="Seeing 3/5, transparency good, dew after 1 am…" />
            </label>
            <div className="col-span-2 flex flex-wrap gap-1.5">
              {SEEING_TAGS.map((tag) => (
                <Chip key={tag} onClick={() => setDraft({ ...draft, seeing_notes: draft.seeing_notes ? `${draft.seeing_notes}; ${tag}` : tag })}>
                  + {tag}
                </Chip>
              ))}
            </div>
          </div>
          <Button size="lg" variant="solid" className="mt-4 w-full" onClick={submit}>
            <Save size={18} /> {draft.id ? 'Update entry' : 'Save entry'}
          </Button>
        </Card>
      )}

      <Card title="Export logbook">
        <div className="grid grid-cols-3 gap-2">
          <Button size="lg" onClick={() => void exportAs('csv')}>
            <FileSpreadsheet size={18} /> CSV
          </Button>
          <Button size="lg" onClick={() => void exportAs('md')}>
            <FileText size={18} /> MD
          </Button>
          <Button size="lg" onClick={() => void exportAs('json')}>
            <FileJson size={18} /> JSON
          </Button>
        </div>
        {msg && (
          <p key={msg} className="anim-fade-up mt-2 text-xs text-muted" role="status">
            {msg}
          </p>
        )}
      </Card>

      <LogStats log={log} />
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="label flex items-center gap-2 px-1">
          <span className="mono text-[13px] font-semibold text-ink">{String(log.length).padStart(3, '0')}</span>
          {log.length === 1 ? 'entry' : 'entries'} · observation log
        </h2>
        {log.length === 0 && <Card><p className="text-sm text-muted">No observations yet. Tap “Spotted it” on a target card or add an entry above.</p></Card>}
        <div className="stagger stagger-fast grid gap-2 land-xl:grid-cols-2">
        {log.map((e) => (
          <article key={e.id} className="panel cv-auto p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="mono font-semibold">{e.date}</p>
                <p className="truncate text-sm text-muted">
                  {e.location} · {e.gear_used === 'naked' ? 'naked eye' : e.gear_used}
                </p>
              </div>
              <ScoreBadge label={scoreLabel(e.sky_score)} score={e.sky_score} />
            </div>
            {e.targets_spotted.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {e.targets_spotted.map((t) => (
                  <span key={t} className="mono rounded-md border border-line bg-surface-2 px-2 py-0.5 text-[11px]">
                    {t}
                  </span>
                ))}
              </div>
            )}
            {e.seeing_notes && <p className="mt-2 text-sm leading-snug text-muted">{e.seeing_notes}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <Button size="sm" onClick={() => edit(e)}>
                <Pencil size={14} /> Edit
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  if (window.confirm(`Delete the log entry for ${e.date}?`)) deleteLogEntry(e.id)
                }}
              >
                <Trash2 size={14} /> Delete
              </Button>
            </div>
          </article>
        ))}
        </div>
      </section>
    </div>
  )
}

/** Small summary panel: sessions, distinct targets, nights this year and the most-used gear. */
function LogStats({ log }: { log: LogEntry[] }) {
  if (log.length === 0) return null
  const targets = new Set(log.flatMap((e) => e.targets_spotted.map((t) => t.toLowerCase())))
  const year = new Date().getFullYear().toString()
  const thisYear = log.filter((e) => e.date.startsWith(year)).length
  const avg = Math.round(log.reduce((a, e) => a + e.sky_score, 0) / log.length)
  return (
    <Card title="Log telemetry">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Sessions" value={log.length} />
        <Stat label="Distinct targets" value={targets.size} />
        <Stat label={`Nights in ${year}`} value={thisYear} />
        <Stat label="Avg sky score" value={avg} sub={scoreLabel(avg)} />
      </div>
    </Card>
  )
}
