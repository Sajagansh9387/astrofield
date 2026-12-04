#!/usr/bin/env node
/**
 * Packages a build for over-the-air delivery.
 *
 *   ota/bundle.zip        – dist/ zipped with index.html at the root (what LiveUpdate.downloadBundle expects)
 *   ota/app-debug.apk     – copied from the Gradle output, when it exists
 *   ota/version.json      – update manifest (see VersionManifest in src/services/appUpdater.ts)
 *   ota-manifest/         – just version.json; CI publishes this folder to the `ota` branch so the app
 *                           can read it from raw.githubusercontent.com (CORS-friendly, no API rate limit)
 *
 * Environment (all optional locally; set by the GitHub workflow):
 *   BUILD_NUMBER             monotonically increasing build number (CI: github.run_number)
 *   GITHUB_REPOSITORY        owner/repo used for the release download URLs
 *   GITHUB_SHA               commit id recorded in the manifest
 *   MIN_NATIVE_VERSION_CODE  oldest installed APK versionCode that may receive this web bundle (default 1).
 *                            Raise it whenever you add/upgrade a native Capacitor plugin.
 *   RELEASE_NOTES            short text shown in the update banner
 *   OTA_BASE_URL             host the files somewhere other than GitHub Releases (…/bundle.zip, …/app-debug.apk)
 *
 * The zip is written by a tiny built-in writer (no `zip` binary needed) with fixed timestamps,
 * so identical dist/ contents always produce an identical checksum.
 */
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const outDir = join(root, 'ota')
const manifestDir = join(root, 'ota-manifest')
const apkSrc = join(root, 'android/app/build/outputs/apk/debug/app-debug.apk')

if (!existsSync(join(dist, 'index.html'))) {
  console.error('[make-ota] dist/index.html not found — run `npm run build` first.')
  process.exit(1)
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const cap = readFileSync(join(root, 'capacitor.config.ts'), 'utf8')
const appId = cap.match(/appId:\s*'([^']+)'/)?.[1] ?? 'com.astrofield.companion'

const buildNumber = Number.parseInt(process.env.BUILD_NUMBER || process.env.VITE_BUILD_NUMBER || '0', 10) || 0
if (!buildNumber) console.warn('[make-ota] BUILD_NUMBER is not set — manifest will say build 0, which installed apps never treat as newer.')
const repo = process.env.GITHUB_REPOSITORY || process.env.VITE_GITHUB_REPO || 'your-github-user/astrofield'
const tag = `build-${buildNumber}`
const base = (process.env.OTA_BASE_URL || `https://github.com/${repo}/releases/download/${tag}`).replace(/\/+$/, '')
const minNative = Number.parseInt(process.env.MIN_NATIVE_VERSION_CODE || '1', 10) || 1
const versionName = `${pkg.version}+${buildNumber}`

// ── Minimal deterministic ZIP writer (deflate, UTF-8 names, no zip64) ─────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
const crc32 =
  typeof zlib.crc32 === 'function'
    ? (buf) => zlib.crc32(buf) >>> 0
    : (buf) => {
        let c = 0xffffffff
        for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
        return (c ^ 0xffffffff) >>> 0
      }

function listFiles(dir) {
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...listFiles(p))
    else out.push(p)
  }
  return out
}

function zipDirectory(dir) {
  const DOS_TIME = 0 // 00:00:00
  const DOS_DATE = (2020 - 1980) << 9 | 1 << 5 | 1 // 2020-01-01
  const locals = []
  const centrals = []
  let offset = 0
  const files = listFiles(dir)
  for (const file of files) {
    const name = Buffer.from(relative(dir, file).split(sep).join('/'), 'utf8')
    const data = readFileSync(file)
    const crc = crc32(data)
    const deflated = zlib.deflateRawSync(data, { level: 9 })
    const stored = deflated.length >= data.length
    const body = stored ? data : deflated
    const method = stored ? 0 : 8

    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4) // version needed
    lh.writeUInt16LE(0x0800, 6) // UTF-8 names
    lh.writeUInt16LE(method, 8)
    lh.writeUInt16LE(DOS_TIME, 10)
    lh.writeUInt16LE(DOS_DATE, 12)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(body.length, 18)
    lh.writeUInt32LE(data.length, 22)
    lh.writeUInt16LE(name.length, 26)
    lh.writeUInt16LE(0, 28)
    locals.push(lh, name, body)

    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(0x031e, 4) // made by: Unix, spec 3.0
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(0x0800, 8)
    ch.writeUInt16LE(method, 10)
    ch.writeUInt16LE(DOS_TIME, 12)
    ch.writeUInt16LE(DOS_DATE, 14)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(body.length, 20)
    ch.writeUInt32LE(data.length, 24)
    ch.writeUInt16LE(name.length, 28)
    ch.writeUInt16LE(0, 30) // extra
    ch.writeUInt16LE(0, 32) // comment
    ch.writeUInt16LE(0, 34) // disk
    ch.writeUInt16LE(0, 36) // internal attrs
    ch.writeUInt32LE((0o100644 << 16) >>> 0, 38) // -rw-r--r--
    ch.writeUInt32LE(offset, 42)
    centrals.push(ch, name)

    offset += lh.length + name.length + body.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return { zip: Buffer.concat([...locals, cd, end]), count: files.length }
}

// ── Package ─────────────────────────────────────────────────────────────────
rmSync(outDir, { recursive: true, force: true })
rmSync(manifestDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
mkdirSync(manifestDir, { recursive: true })

const { zip, count } = zipDirectory(dist)
writeFileSync(join(outDir, 'bundle.zip'), zip)
const checksum = createHash('sha256').update(zip).digest('hex')
console.log(`[make-ota] bundle.zip: ${count} files, ${(zip.length / 1024).toFixed(1)} KiB, sha256 ${checksum}`)

let apk = null
if (existsSync(apkSrc)) {
  copyFileSync(apkSrc, join(outDir, 'app-debug.apk'))
  const size = statSync(apkSrc).size
  apk = { versionCode: buildNumber || 1, versionName, url: `${base}/app-debug.apk`, size }
  console.log(`[make-ota] app-debug.apk: ${(size / 1048576).toFixed(1)} MiB`)
} else {
  console.warn('[make-ota] No APK at android/app/build/outputs/apk/debug/app-debug.apk — manifest will only advertise the web bundle.')
}

const manifest = {
  app: appId,
  versionName,
  buildNumber,
  commit: (process.env.GITHUB_SHA || '').slice(0, 12) || undefined,
  publishedAt: new Date().toISOString(),
  notes: (process.env.RELEASE_NOTES || '').split('\n')[0].slice(0, 200) || undefined,
  web: {
    bundleId: tag,
    url: `${base}/bundle.zip`,
    checksum,
    minNativeVersionCode: minNative,
    size: zip.length,
  },
  ...(apk ? { apk } : {}),
}

const json = `${JSON.stringify(manifest, null, 2)}\n`
writeFileSync(join(outDir, 'version.json'), json)
writeFileSync(join(manifestDir, 'version.json'), json)
console.log(`[make-ota] version.json → ota/ and ota-manifest/ (build ${buildNumber}, bundle ${tag}, min native ${minNative})`)
