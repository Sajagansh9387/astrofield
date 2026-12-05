import { CheckCircle2, CloudSun, Download, ExternalLink, RefreshCw, Settings2, Sparkles, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useUpdateState } from '../components/UpdateBanner'
import { Button, Card, Segmented, Stat, cx } from '../components/ui'
import { applyWebUpdate, checkForUpdates, defaultManifestUrl, openExternal, releasesPageUrl, resetToBuiltInBundle } from '../services/appUpdater'
import { defaultRemoteDbUrl } from '../services/eventDatabase'
import { loadHistory } from '../services/weatherForecastService'
import { CountUp, useMounted } from '../lib/motion'
import { fmtAgo } from '../lib/time'
import { useApp } from '../state/AppContext'

export function ProgressTab() {
  const { log, db, settings, updateSettings, tonight, sync, syncNow } = useApp()
  const u = useUpdateState()
  const [dbUrl, setDbUrl] = useState(settings.remoteDbUrl)
  const [manifestUrl, setManifestUrl] = useState(settings.updateManifestUrl)
  const [checkMsg, setCheckMsg] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  // Normalise logged target names to catalog IDs ("Orion Nebula" → M42).
  const resolver = useMemo(() => {
    const m = new Map<string, string>()
    for (const o of db.deepSky) {
      m.set(o.id.toLowerCase(), o.id)
      m.set(o.name.toLowerCase(), o.id)
      if (o.alias) m.set(o.alias.toLowerCase(), o.id)
      for (const n of o.caldwell ?? []) {
        m.set(`c${n}`, o.id)
        m.set(`caldwell ${n}`, o.id)
      }
    }
    return (s: string) => m.get(s.trim().toLowerCase()) ?? m.get(s.trim().toLowerCase().replace(/^m\s+/, 'm')) ?? s.trim()
  }, [db.deepSky])

  const stats = useMemo(() => {
    const nights = new Set(log.map((e) => e.date))
    const objects = new Set(log.flatMap((e) => e.targets_spotted.map(resolver)))
    const loggedMessier = new Set([...objects].filter((id) => /^M\d{1,3}$/.test(id)))
    const allMessier = new Set([...loggedMessier, ...settings.manualMessier])
    const hist = loadHistory()
    const past = Object.entries(hist).filter(([k]) => k < tonight)
    const clear = past.filter(([, h]) => h.score >= 65).length
    const avgLogged = log.length ? Math.round(log.reduce((s, e) => s + e.sky_score, 0) / log.length) : null
    const byId = new Map(db.deepSky.map((o) => [o.id, o]))
    const caldwell = new Set([...objects].flatMap((id) => byId.get(id)?.caldwell ?? []))
    const kinds = { galaxies: 0, clusters: 0, nebulae: 0 }
    for (const id of objects) {
      const type = byId.get(id)?.type ?? ''
      if (type.startsWith('Galaxy')) kinds.galaxies++
      else if (type.includes('Cluster') || type === 'Asterism' || type === 'Star Cloud') kinds.clusters++
      else if (type.includes('Nebula') || type === 'Supernova Remnant') kinds.nebulae++
    }
    return { nights: nights.size, objects: objects.size, loggedMessier, allMessier, caldwell: caldwell.size, kinds, tracked: past.length, clear, avgLogged }
  }, [log, resolver, settings.manualMessier, tonight, db.deepSky])

  const toggleManual = (id: string) => {
    if (stats.loggedMessier.has(id)) return
    const set = new Set(settings.manualMessier)
    if (set.has(id)) set.delete(id)
    else set.add(id)
    updateSettings({ manualMessier: [...set] })
  }

  const checkAll = async () => {
    setChecking(true)
    setCheckMsg(null)
    updateSettings({ remoteDbUrl: dbUrl.trim() || defaultRemoteDbUrl(), updateManifestUrl: manifestUrl.trim() || defaultManifestUrl() })
    const [s, d] = await Promise.all([checkForUpdates(manifestUrl.trim() || defaultManifestUrl(), true), syncNow()])
    const parts: string[] = []
    if (s.lastError) parts.push(`App: ${s.lastError}`)
    else if (s.webUpdate === 'ready') parts.push(`App: build ${s.latest?.buildNumber} downloaded — restart to apply`)
    else if (s.webUpdate === 'available-web') parts.push(`App: build ${s.latest?.buildNumber} available — reload to apply`)
    else if (s.webUpdate === 'incompatible') parts.push('App: newer bundle needs a newer APK — download it below')
    else parts.push(`App: up to date (build ${s.currentBuild}${s.latest ? `, latest ${s.latest.buildNumber}` : ''})`)
    parts.push(d.ok ? `Data: ${d.added} new, ${d.updated} updated` : `Data: ${d.error}`)
    setCheckMsg(parts.join(' · '))
    setChecking(false)
  }

  const pct = Math.round((stats.allMessier.size / 110) * 100)
  const mounted = useMounted()
  const hitRate = stats.tracked ? Math.round((stats.clear / stats.tracked) * 100) : null

  return (
    <div className="flex flex-col gap-4 land:grid land:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)] land:items-start land:gap-5">
      <div className="stagger flex flex-col gap-4">
      <Card hud title="Astronomy progress" icon={<Trophy size={18} className="text-accent" />}>
        <div className="stagger stagger-fast grid grid-cols-2 gap-2 land-xl:grid-cols-4 [@media(min-width:640px)_and_(orientation:portrait)]:grid-cols-4">
          <Stat label="Nights observed" value={<CountUp value={stats.nights} />} />
          <Stat label="Unique objects" value={<CountUp value={stats.objects} />} />
          <Stat label="Messier objects" value={<><CountUp value={stats.allMessier.size} /> / 110</>} sub={`${pct}% complete`} />
          <Stat label="Clear-sky hit rate" value={hitRate != null ? <><CountUp value={hitRate} />%</> : '—'} sub={stats.tracked ? `${stats.clear} of ${stats.tracked} tracked nights scored Good+` : 'builds up as forecasts are tracked'} />
          <Stat label="Avg logged sky score" value={stats.avgLogged != null ? <CountUp value={stats.avgLogged} /> : '—'} />
          <Stat label="Caldwell objects" value={<><CountUp value={stats.caldwell} /> / 109</>} sub="Patrick Moore’s list of the best non-Messier sights" />
          <Stat label="Log entries" value={<CountUp value={log.length} />} />
          <Stat
            label="Galaxies · clusters · nebulae"
            value={
              <>
                <CountUp value={stats.kinds.galaxies} /> · <CountUp value={stats.kinds.clusters} /> · <CountUp value={stats.kinds.nebulae} />
              </>
            }
          />
        </div>
      </Card>

      <Card title="Messier checklist" icon={<Sparkles size={18} className="text-accent" />}>
        <div className="mb-1 flex items-baseline justify-between">
          <span className="label">Catalogue completion</span>
          <span className="mono text-sm font-semibold text-accent">{pct}%</span>
        </div>
        <div className="mb-3 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={stats.allMessier.size} aria-valuemin={0} aria-valuemax={110} aria-label="Messier progress">
          <div className="h-full origin-left rounded-full bg-accent transition-[width] duration-1000" style={{ width: mounted ? `${pct}%` : '0%', transitionTimingFunction: 'var(--ease-out)' }} />
        </div>
        <p className="mb-3 text-xs text-muted">Filled tiles come from your logbook; tap any other tile to tick it off manually.</p>
        <div className="grid grid-cols-8 gap-1 sm:grid-cols-10 land-xl:grid-cols-11">
          {Array.from({ length: 110 }, (_, i) => `M${i + 1}`).map((id) => {
            const logged = stats.loggedMessier.has(id)
            const manual = settings.manualMessier.includes(id)
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleManual(id)}
                aria-pressed={logged || manual}
                className={cx(
                  'mono flex h-10 items-center justify-center rounded-lg border text-[11px] font-semibold transition-[background-color,color,border-color,transform] duration-300 active:scale-90',
                  logged ? 'border-accent bg-accent text-accent-ink' : manual ? 'anim-pop tint-accent border-accent/60 text-accent' : 'border-line bg-surface-2/50 text-faint',
                )}
              >
                {id.slice(1)}
              </button>
            )
          })}
        </div>
      </Card>
      </div>

      <div className="stagger flex flex-col gap-4">
      <Card title="Updates & data sync" icon={<CloudSun size={18} className="text-accent" />}>
        <Button size="lg" variant="solid" className="w-full" onClick={() => void checkAll()} disabled={checking}>
          <RefreshCw size={18} className={cx(checking && 'animate-spin')} /> Check for App & Data Updates
        </Button>
        {checkMsg && (
          <p key={checkMsg} className="anim-fade-up mt-2 text-sm text-muted" role="status">
            {checkMsg}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {(u.webUpdate === 'ready' || u.webUpdate === 'available-web') && (
            <Button variant="solid" onClick={() => void applyWebUpdate()}>
              <CheckCircle2 size={16} /> Restart into build {u.latest?.buildNumber}
            </Button>
          )}
          {u.apkUpdate && (
            <Button onClick={() => void openExternal(u.apkUpdate!.url)}>
              <Download size={16} /> Download APK {u.apkUpdate.versionName}
            </Button>
          )}
          <Button onClick={() => void openExternal(releasesPageUrl())}>
            <ExternalLink size={16} /> Releases page
          </Button>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-xs [&_dd]:font-mono [&_dd]:text-[11.5px] [&_dd]:tabular-nums [&_dt]:self-center [&_dt]:font-mono [&_dt]:text-[10px] [&_dt]:uppercase [&_dt]:tracking-[0.12em] [&_dt]:text-muted">
          <dt>App version</dt>
          <dd>
            {u.appVersion} · build {u.currentBuild} ({__COMMIT_SHA__})
          </dd>
          <dt>Native APK</dt>
          <dd>{u.native ? `${u.nativeVersionName ?? '?'} (code ${u.nativeVersionCode ?? '?'})` : 'Web preview'}</dd>
          <dt>Running bundle</dt>
          <dd className="truncate">{u.currentBundleId ?? 'built-in'}</dd>
          <dt>Latest published</dt>
          <dd>{u.latest ? `build ${u.latest.buildNumber} (${u.latest.versionName})` : 'unknown'}</dd>
          <dt>Last update check</dt>
          <dd>{fmtAgo(u.lastChecked)}</dd>
          <dt>Capawesome Cloud</dt>
          <dd>{u.cloudEnabled ? 'enabled (background auto-update)' : 'not configured — using GitHub OTA'}</dd>
          <dt>Event database</dt>
          <dd>
            v{db.dataVersion} · synced {fmtAgo(sync.syncedAt)}
          </dd>
        </dl>
        {u.native && u.currentBundleId && (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => void resetToBuiltInBundle()}>
            Reset to built-in bundle
          </Button>
        )}
      </Card>

      <Card title="Settings" icon={<Settings2 size={18} className="text-accent" />}>
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-xs text-muted">
            Remote event database URL (raw GitHub JSON)
            <input className="min-h-12 px-3 text-sm" value={dbUrl} onChange={(e) => setDbUrl(e.target.value)} onBlur={() => updateSettings({ remoteDbUrl: dbUrl.trim() || defaultRemoteDbUrl() })} spellCheck={false} autoCapitalize="off" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">
            App update manifest URL (version.json)
            <input className="min-h-12 px-3 text-sm" value={manifestUrl} onChange={(e) => setManifestUrl(e.target.value)} onBlur={() => updateSettings({ updateManifestUrl: manifestUrl.trim() || defaultManifestUrl() })} spellCheck={false} autoCapitalize="off" />
          </label>
          <Button
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() => {
              setDbUrl(defaultRemoteDbUrl())
              setManifestUrl(defaultManifestUrl())
              updateSettings({ remoteDbUrl: defaultRemoteDbUrl(), updateManifestUrl: defaultManifestUrl() })
            }}
          >
            Restore default URLs
          </Button>
          <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
            Auto-sync database when online
            <input type="checkbox" className="h-6 w-6" checked={settings.autoSync} onChange={(e) => updateSettings({ autoSync: e.target.checked })} />
          </label>
          <div className="flex items-center justify-between gap-3 text-sm">
            Time format
            <Segmented<'24' | '12'> className="w-40" value={settings.hour12 ? '12' : '24'} onChange={(v) => updateSettings({ hour12: v === '12' })} options={[{ value: '24', label: '24 h' }, { value: '12', label: '12 h' }]} />
          </div>
          <p className="text-xs leading-relaxed text-faint">
            Weather: Open-Meteo (free, no key) · Ephemerides: astronomy-engine, computed offline on your device · Deep-sky catalogue: {db.deepSky.length} objects, extended from OpenNGC by Mattia Verga (CC BY-SA 4.0) · Star field & constellation figures: d3-celestial © 2015 Olaf Frohn (BSD-3-Clause; full notice in the project README) · Meteor showers: IMO working list · Everything you log stays in this device’s storage until you export it.
          </p>
        </div>
      </Card>
      </div>
    </div>
  )
}
