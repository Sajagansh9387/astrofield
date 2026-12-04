import { Download, RefreshCw, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { applyWebUpdate, dismissApkBanner, getUpdateState, openExternal, subscribeUpdates, type UpdateState } from '../services/appUpdater'
import { Button } from './ui'

export function useUpdateState(): UpdateState {
  const [s, setS] = useState(getUpdateState)
  useEffect(() => subscribeUpdates(setS), [])
  return s
}

/** One-tap update banner: staged OTA bundle → restart; newer APK → download. */
export function UpdateBanner() {
  const u = useUpdateState()
  const [hideRollback, setHideRollback] = useState(false)

  if (u.rolledBack && !hideRollback) {
    return (
      <Banner icon={<RotateCcw size={18} />} text="The last update failed to start and was rolled back automatically." onClose={() => setHideRollback(true)} />
    )
  }
  if (u.webUpdate === 'downloading') {
    return <Banner icon={<RefreshCw size={18} className="animate-spin" />} text={`Downloading update… ${u.downloadProgress ?? 0}%`} />
  }
  if (u.webUpdate === 'ready' || u.webUpdate === 'available-web') {
    return (
      <Banner
        icon={<RefreshCw size={18} />}
        text={`AstroField ${u.latest ? `build ${u.latest.buildNumber}` : 'update'} is ready${u.latest?.notes ? ` — ${u.latest.notes}` : ''}. It also applies on next launch.`}
        action={
          <Button size="sm" variant="solid" onClick={() => void applyWebUpdate()}>
            Restart now
          </Button>
        }
      />
    )
  }
  if (u.apkUpdate && u.dismissedApk !== u.apkUpdate.versionCode) {
    const apk = u.apkUpdate
    return (
      <Banner
        icon={<Download size={18} />}
        text={`New app release ${apk.versionName} (build ${apk.versionCode}) is available.`}
        action={
          <Button size="sm" variant="solid" onClick={() => void openExternal(apk.url)}>
            Get APK
          </Button>
        }
        onClose={() => dismissApkBanner(apk.versionCode)}
      />
    )
  }
  return null
}

function Banner({ icon, text, action, onClose }: { icon: React.ReactNode; text: string; action?: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="mx-auto mt-2 w-full max-w-3xl px-3" role="status">
      <div className="flex items-center gap-3 rounded-2xl border border-accent bg-surface-2 px-3 py-2 text-sm">
        <span className="text-accent">{icon}</span>
        <p className="flex-1 leading-snug">{text}</p>
        {action}
        {onClose && (
          <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted" aria-label="Dismiss">
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  )
}
