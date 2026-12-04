/**
 * Self-updating app mechanism (two layers).
 *
 *  Layer 1 — Over-the-air web bundles (@capawesome/capacitor-live-update)
 *    • LiveUpdate.ready() is called on launch; with `readyTimeout: 10000` in capacitor.config.ts
 *      the plugin automatically rolls back to the last working bundle if a new one fails to boot.
 *    • `autoUpdateStrategy: 'background'` handles Capawesome Cloud updates (when an app ID is
 *      configured) and fires `nextBundleSet`, which we surface as "Update ready — restart".
 *    • Self-hosted: the GitHub Actions workflow publishes `bundle.zip` + `version.json`.
 *      If version.json advertises a newer build, we download the zip (checksum-verified),
 *      stage it with setNextBundle(), and offer a one-tap restart (or apply on next launch).
 *
 *  Layer 2 — Native APK releases
 *    • version.json also lists the newest APK. If its versionCode is newer than the installed
 *      one, a non-intrusive banner offers a direct download from GitHub Releases.
 */
import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { LiveUpdate } from '@capawesome/capacitor-live-update'
import { getJson, isOnline } from '../lib/http'
import { KEYS, load, save } from '../lib/storage'

export interface VersionManifest {
  app?: string
  versionName: string
  buildNumber: number
  commit?: string
  publishedAt?: string
  notes?: string
  web?: { bundleId: string; url: string; checksum?: string; minNativeVersionCode?: number }
  apk?: { versionCode: number; versionName?: string; url: string; size?: number }
}

export type WebUpdateStatus = 'none' | 'downloading' | 'ready' | 'available-web' | 'incompatible'

export interface UpdateState {
  native: boolean
  appVersion: string
  currentBuild: number
  nativeVersionCode: number | null
  nativeVersionName: string | null
  currentBundleId: string | null
  cloudEnabled: boolean
  checking: boolean
  lastChecked: number | null
  lastError: string | null
  latest: VersionManifest | null
  webUpdate: WebUpdateStatus
  nextBundleId: string | null
  downloadProgress: number | null
  apkUpdate: { versionCode: number; versionName: string; url: string } | null
  dismissedApk: number | null
  rolledBack: boolean
}

interface Persisted {
  lastChecked: number | null
  dismissedApk: number | null
  latest: VersionManifest | null
}

const persisted = load<Persisted>(KEYS.update, { lastChecked: null, dismissedApk: null, latest: null })

let state: UpdateState = {
  native: Capacitor.isNativePlatform(),
  appVersion: __APP_VERSION__,
  currentBuild: __BUILD_NUMBER__,
  nativeVersionCode: null,
  nativeVersionName: null,
  currentBundleId: null,
  cloudEnabled: false,
  checking: false,
  lastChecked: persisted.lastChecked,
  lastError: null,
  latest: persisted.latest,
  webUpdate: 'none',
  nextBundleId: null,
  downloadProgress: null,
  apkUpdate: null,
  dismissedApk: persisted.dismissedApk,
  rolledBack: false,
}

const listeners = new Set<(s: UpdateState) => void>()

function setState(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch }
  save<Persisted>(KEYS.update, { lastChecked: state.lastChecked, dismissedApk: state.dismissedApk, latest: state.latest })
  listeners.forEach((l) => l(state))
}

export function getUpdateState(): UpdateState {
  return state
}

export function subscribeUpdates(listener: (s: UpdateState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function defaultManifestUrl(): string {
  return `https://raw.githubusercontent.com/${__GITHUB_REPO__}/ota/version.json`
}

export function releasesPageUrl(): string {
  return `https://github.com/${__GITHUB_REPO__}/releases/latest`
}

let initialized = false
let manifestUrlRef = defaultManifestUrl()
const STALE_MS = 6 * 3600 * 1000

/** Call once on app mount. Never throws. */
export async function initAppUpdater(manifestUrl: string): Promise<void> {
  manifestUrlRef = manifestUrl || defaultManifestUrl()
  if (initialized) return
  initialized = true
  if (state.native) {
    // 1) Tell the live-update plugin this bundle booted fine (prevents automatic rollback).
    try {
      const r = await LiveUpdate.ready()
      setState({ currentBundleId: r.currentBundleId, rolledBack: r.rollback })
    } catch (err) {
      console.warn('LiveUpdate.ready failed', err)
    }
    try {
      const info = await App.getInfo()
      setState({ nativeVersionCode: Number.parseInt(info.build, 10) || 0, nativeVersionName: info.version })
    } catch {
      /* ignore */
    }
    try {
      const cfg = await LiveUpdate.getConfig()
      setState({ cloudEnabled: !!cfg.appId })
    } catch {
      /* ignore */
    }
    // 2) Background (Capawesome Cloud) updates staged by the plugin itself.
    LiveUpdate.addListener('nextBundleSet', (e) => {
      if (e.bundleId && e.bundleId !== state.currentBundleId) setState({ webUpdate: 'ready', nextBundleId: e.bundleId })
    }).catch(() => undefined)
    LiveUpdate.addListener('downloadBundleProgress', (e) => {
      setState({ downloadProgress: Math.round(e.progress * 100) })
    }).catch(() => undefined)
    App.addListener('resume', () => {
      if (!state.lastChecked || Date.now() - state.lastChecked > STALE_MS) void checkForUpdates(manifestUrlRef)
    }).catch(() => undefined)
  }
  // 3) Initial self-hosted check shortly after start-up so it never delays first paint.
  setTimeout(() => void checkForUpdates(manifestUrlRef), 4000)
  window.addEventListener('online', () => void checkForUpdates(manifestUrlRef))
}

function validManifest(m: unknown): m is VersionManifest {
  if (!m || typeof m !== 'object') return false
  const r = m as Record<string, unknown>
  return typeof r.buildNumber === 'number' && typeof r.versionName === 'string'
}

async function stageWebBundle(m: VersionManifest): Promise<void> {
  const web = m.web
  if (!web) return
  if (state.currentBundleId === web.bundleId) return
  const blocked = await LiveUpdate.getBlockedBundles().catch(() => ({ bundleIds: [] as string[] }))
  if (blocked.bundleIds.includes(web.bundleId)) {
    setState({ lastError: `Bundle ${web.bundleId} was rolled back earlier and is blocked` })
    return
  }
  const { bundleIds } = await LiveUpdate.getBundles()
  if (!bundleIds.includes(web.bundleId)) {
    setState({ webUpdate: 'downloading', downloadProgress: 0 })
    await LiveUpdate.downloadBundle({ url: web.url, bundleId: web.bundleId, checksum: web.checksum || undefined })
  }
  await LiveUpdate.setNextBundle({ bundleId: web.bundleId })
  setState({ webUpdate: 'ready', nextBundleId: web.bundleId, downloadProgress: null })
}

/**
 * Check Capawesome Cloud (if configured), the self-hosted version.json and the APK release.
 * `userInitiated` also allows staging OTA bundles on local (build 0) developer builds.
 */
export async function checkForUpdates(manifestUrl = manifestUrlRef, userInitiated = false): Promise<UpdateState> {
  if (state.checking) return state
  if (!isOnline()) {
    setState({ lastError: 'Offline — will check again when connected' })
    return state
  }
  setState({ checking: true, lastError: null })
  try {
    if (state.native && state.cloudEnabled) {
      try {
        const r = await LiveUpdate.sync()
        if (r.nextBundleId && r.nextBundleId !== state.currentBundleId) setState({ webUpdate: 'ready', nextBundleId: r.nextBundleId })
      } catch (err) {
        console.warn('Capawesome sync failed', err)
      }
    }
    const raw = await getJson<unknown>(manifestUrl, 15000)
    if (!validManifest(raw)) throw new Error('version.json is missing buildNumber/versionName')
    const m = raw
    setState({ latest: m })
    const newer = m.buildNumber > state.currentBuild
    if (newer && state.webUpdate !== 'ready') {
      if (!state.native) setState({ webUpdate: 'available-web' })
      else if (m.web?.url && (state.currentBuild > 0 || userInitiated)) {
        const minNative = m.web.minNativeVersionCode ?? 0
        if ((state.nativeVersionCode ?? 0) >= minNative) await stageWebBundle(m)
        else setState({ webUpdate: 'incompatible' })
      }
    }
    if (state.native && m.apk && state.nativeVersionCode != null && m.apk.versionCode > state.nativeVersionCode) {
      setState({ apkUpdate: { versionCode: m.apk.versionCode, versionName: m.apk.versionName ?? m.versionName, url: m.apk.url } })
    } else {
      setState({ apkUpdate: null })
    }
    setState({ lastChecked: Date.now() })
  } catch (err) {
    setState({ lastError: err instanceof Error ? err.message : String(err), webUpdate: state.webUpdate === 'downloading' ? 'none' : state.webUpdate, downloadProgress: null })
  } finally {
    setState({ checking: false })
  }
  return state
}

/** Restart into the staged bundle (native) or reload the page (browser). */
export async function applyWebUpdate(): Promise<void> {
  if (state.native) await LiveUpdate.reload()
  else window.location.reload()
}

export async function openExternal(url: string): Promise<void> {
  if (state.native) await Browser.open({ url })
  else window.open(url, '_blank', 'noopener')
}

export function dismissApkBanner(versionCode: number): void {
  setState({ dismissedApk: versionCode })
}

/** Revert to the bundle shipped inside the APK (escape hatch in Settings). */
export async function resetToBuiltInBundle(): Promise<void> {
  if (!state.native) return
  await LiveUpdate.reset()
  await LiveUpdate.reload()
}
