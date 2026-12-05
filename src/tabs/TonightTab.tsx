import { AlertTriangle, CheckCircle2, CloudOff, Droplets, Info, MoonStar, RefreshCw, Sunset, Wind } from 'lucide-react'
import { DarkAdaptTimer } from '../components/DarkAdaptTimer'
import { ForecastStrip } from '../components/ForecastStrip'
import { HotTargets } from '../components/HotTargets'
import { HourlyTimeline } from '../components/HourlyTimeline'
import { MoonIcon } from '../components/MoonIcon'
import { NextUp } from '../components/NextUp'
import { ScoreGauge } from '../components/ScoreGauge'
import { Button, Card, ScoreBadge, Stat, StatusLight, cx } from '../components/ui'
import { moonPhaseName } from '../lib/astro'
import { fmtAgo, fmtDate, fmtDuration, keyNoon } from '../lib/time'
import { useApp } from '../state/AppContext'
import { useTargets } from '../state/useTargets'
import type { Alert, ScoreLabel } from '../types'

const GO_STATUS: Record<ScoreLabel, { tone: 'prime' | 'good' | 'fair' | 'poor'; text: string }> = {
  Prime: { tone: 'prime', text: 'Go · prime conditions' },
  Good: { tone: 'good', text: 'Go for observing' },
  Fair: { tone: 'fair', text: 'Marginal' },
  Poor: { tone: 'poor', text: 'No-go' },
}

// Two-column dashboard on landscape screens. On phones the column wrappers dissolve (display: contents)
// and `order` keeps the single-column reading order.
const COLS = 'flex flex-col gap-4 land:grid land:grid-cols-[minmax(360px,440px)_minmax(0,1fr)] land:items-start land:gap-5'
const COL = 'stagger contents land:flex land:flex-col land:gap-4'

export function TonightTab() {
  const { selectedNight: night, tonight, tz, fmt, weather, refreshWeather, location, bortle, gear } = useApp()
  const targets = useTargets(night)
  if (!night) return null
  const noon = keyNoon(night.key, tz)
  const isTonight = night.key === tonight
  const win = night.bestWindow

  const go = GO_STATUS[night.label]
  return (
    <div className={COLS}>
      <div className={COL}>
      <Card hud className="order-1">
        <div className="mb-1 flex items-start justify-between gap-2">
          <div>
            <p className="label !text-accent">{isTonight ? 'Tonight · conditions' : 'Selected night · conditions'}</p>
            <h1 className="mt-1 text-xl font-semibold leading-tight tracking-tight">{fmtDate(noon, tz, 'long')}</h1>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <ScoreBadge label={night.label} />
            <StatusLight tone={go.tone} blink>
              {go.text}
            </StatusLight>
          </div>
        </div>
        <div className="flex flex-col items-center">
          <ScoreGauge score={night.score} label={night.label} size={220} />
          <p className="mt-1 text-center text-xs text-muted">
            Observing score for {location.name} · Bortle {bortle} · {gear === 'naked' ? 'naked eye' : gear}
            {!night.hasWeather && ' · astro-only (no cloud data)'}
          </p>
        </div>
        <div className="panel-accent tint-accent mt-4 rounded-xl border p-3 text-center">
          <p className="label">Best stargazing window</p>
          {win ? (
            <>
              <p className="mono mt-1 text-[30px] font-bold leading-tight tracking-tight">
                {fmt(win.start)} – {fmt(win.end)}
              </p>
              <p className="text-xs text-muted">
                {fmtDuration(win.end - win.start)} · avg score {win.avg}
                {win.marginal && ' · marginal — clouds or moonlight dominate'}
              </p>
            </>
          ) : (
            <p className="py-1 text-sm text-muted">No usable dark window this night.</p>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 [@media(min-width:640px)_and_(orientation:portrait)]:grid-cols-4">
          <Stat label={night.darkKind === 'astronomical' ? 'Astronomical dark' : night.darkKind === 'nautical' ? 'Nautical dark (no full darkness)' : 'Twilight only'} value={`${fmt(night.darkStart)}–${fmt(night.darkEnd)}`} sub={`${fmtDuration(night.darkEnd - night.darkStart)} · sunset ${fmt(night.sunset)}`} />
          <Stat
            label={
              <span className="flex items-center gap-1">
                <MoonIcon phaseDeg={night.moonPhaseDeg} size={14} mirror={location.lat < 0} /> Moon
              </span>
            }
            value={`${Math.round(night.moonIllum * 100)}%`}
            sub={`${moonPhaseName(night.moonPhaseDeg)} · ↑${fmt(night.moonrise)} ↓${fmt(night.moonset)}`}
          />
          <Stat label="Moon-free darkness" value={fmtDuration(night.moonFreeDarkHours * 3600000)} sub="best for faint galaxies" />
          <Stat label="Cloud (dark hours)" value={night.cloudAvg != null ? `${night.cloudAvg}%` : '—'} sub={night.hasWeather ? 'Open-Meteo forecast' : 'beyond forecast / offline'} />
        </div>
      </Card>

      <Card className="order-2" title="Dew & wind alerts" icon={<Droplets size={18} className="text-accent" />}>
        <ul className="flex flex-col gap-2">
          {night.alerts.map((a) => (
            <AlertRow key={a.title} a={a} />
          ))}
        </ul>
      </Card>

      <NextUp className="order-6" />

      <div className="order-7">
        <DarkAdaptTimer />
      </div>
      </div>

      <div className={COL}>
      <Card
        className="order-3"
        title="Best nights ahead (14 days)"
        icon={<Sunset size={18} className="text-accent" />}
        action={
          <Button size="sm" variant="ghost" onClick={() => void refreshWeather()} aria-label="Refresh forecast">
            <RefreshCw size={16} className={cx(weather.loading && 'animate-spin')} />
          </Button>
        }
      >
        <ForecastStrip />
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
          {weather.data ? (
            <>
              Weather {weather.source === 'network' ? 'updated' : 'cached'} {fmtAgo(weather.data.fetchedAt)}
              {weather.error && <span className="text-warn"> · {weather.error}</span>}
            </>
          ) : (
            <>
              <CloudOff size={14} /> {weather.loading ? 'Loading forecast…' : weather.error ?? 'No forecast yet — scores use Moon & darkness only.'}
            </>
          )}
        </p>
      </Card>

      <Card className="order-4" title="Night timeline" icon={<MoonStar size={18} className="text-accent" />}>
        <HourlyTimeline night={night} />
      </Card>

      <div className="order-5">
      {targets ? (
        <HotTargets hot={targets.hot} />
      ) : (
        <Card>
          <span className="sr-only">Calculating targets…</span>
          <div className="flex flex-col gap-3" aria-hidden>
            <div className="skeleton h-5 w-2/3" />
            <div className="skeleton h-16" />
            <div className="skeleton h-16" />
          </div>
        </Card>
      )}
      </div>
      </div>
    </div>
  )
}

function AlertRow({ a }: { a: Alert }) {
  const Icon = a.kind === 'ok' ? CheckCircle2 : a.kind === 'wind' ? Wind : a.kind === 'dew' || a.kind === 'humidity' ? Droplets : a.level === 'info' ? Info : AlertTriangle
  return (
    <li className={cx('flex gap-3 rounded-[10px] border px-3 py-2.5', a.level === 'critical' ? 'tint-poor border-danger/60' : a.level === 'warning' ? 'tint-amber border-warn/60' : 'border-line bg-surface-2')}>
      <Icon size={20} className={cx('mt-0.5 shrink-0', a.level === 'critical' ? 'text-danger' : a.level === 'warning' ? 'text-warn' : 'text-accent')} />
      <div>
        <p className="font-semibold leading-tight">
          {a.level === 'critical' ? 'Alert: ' : a.level === 'warning' ? 'Caution: ' : ''}
          {a.title}
        </p>
        <p className="text-sm leading-snug text-muted">{a.detail}</p>
      </div>
    </li>
  )
}
