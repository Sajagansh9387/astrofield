#!/usr/bin/env node
/**
 * Idempotent post-processing of the generated Capacitor Android project.
 * Run after `npx cap add android` and after every `npx cap sync android`.
 *
 *  • Adds the permissions the app's plugins need (location for GPS, vibrate for the
 *    dark-adaptation timer, legacy storage for exporting the logbook on Android ≤ 10).
 *  • Declares GPS as optional so the APK still installs on devices without it.
 *  • Sets versionCode / versionName from ANDROID_VERSION_CODE / ANDROID_VERSION_NAME
 *    (CI uses the GitHub run number so every build is a valid upgrade of the previous one).
 *  • Signs debug builds with the keystore at DEBUG_KEYSTORE_PATH when that variable is set.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const androidDir = join(root, 'android')

if (!existsSync(androidDir)) {
  console.log('[patch-android] android/ not found — run `npx cap add android` first. Nothing to do.')
  process.exit(0)
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
let changed = 0

// ── AndroidManifest.xml ─────────────────────────────────────────────────────
const manifestPath = join(androidDir, 'app/src/main/AndroidManifest.xml')
if (existsSync(manifestPath)) {
  let xml = readFileSync(manifestPath, 'utf8')
  const before = xml
  const entries = [
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    '<uses-feature android:name="android.hardware.location.gps" android:required="false" />',
  ]
  const missing = entries.filter((line) => {
    const name = line.match(/android:name="([^"]+)"/)[1]
    return !xml.includes(`"${name}"`)
  })
  if (missing.length) {
    const block = missing.map((l) => `    ${l}`).join('\n')
    // Insert right before </manifest> — always valid, regardless of template layout.
    xml = xml.replace(/\n?<\/manifest>\s*$/, `\n    <!-- Added by scripts/patch-android.mjs -->\n${block}\n</manifest>\n`)
  }
  if (xml !== before) {
    writeFileSync(manifestPath, xml)
    changed++
    console.log(`[patch-android] AndroidManifest.xml: added ${missing.length} entr${missing.length === 1 ? 'y' : 'ies'}`)
  } else {
    console.log('[patch-android] AndroidManifest.xml already up to date')
  }
} else {
  console.warn(`[patch-android] ${manifestPath} not found — skipped`)
}

// ── app/build.gradle versioning ─────────────────────────────────────────────
const gradlePath = join(androidDir, 'app/build.gradle')
if (existsSync(gradlePath)) {
  let gradle = readFileSync(gradlePath, 'utf8')
  const before = gradle
  const code = process.env.ANDROID_VERSION_CODE
  const buildNo = process.env.BUILD_NUMBER || code
  const name = process.env.ANDROID_VERSION_NAME || (buildNo ? `${pkg.version}+${buildNo}` : null)

  if (code) {
    const n = Number.parseInt(code, 10)
    if (!Number.isInteger(n) || n < 1 || n > 2100000000) {
      console.error(`[patch-android] ANDROID_VERSION_CODE must be an integer 1…2100000000 (got "${code}")`)
      process.exit(1)
    }
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${n}`)
  }
  if (name) gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${name.replace(/"/g, '')}"`)

  // Debug builds must always be signed with the same key, or Android refuses to install a new APK over
  // the old one. AGP's default debug-key location is not dependable on CI runners, so when
  // DEBUG_KEYSTORE_PATH is set, sign with that keystore explicitly (standard debug passwords/alias).
  if (!gradle.includes('DEBUG_KEYSTORE_PATH')) {
    gradle = gradle.replace(
      /^android \{\n/m,
      `android {
    // Added by scripts/patch-android.mjs: use a fixed debug key when DEBUG_KEYSTORE_PATH is set
    signingConfigs {
        debug {
            def fixedDebugKeystore = System.getenv("DEBUG_KEYSTORE_PATH")
            if (fixedDebugKeystore) {
                storeFile file(fixedDebugKeystore)
                storePassword "android"
                keyAlias "androiddebugkey"
                keyPassword "android"
            }
        }
    }
`,
    )
    if (!gradle.includes('DEBUG_KEYSTORE_PATH')) console.warn('[patch-android] could not find `android {` in build.gradle — debug signing override not added')
  }

  if (gradle !== before) {
    writeFileSync(gradlePath, gradle)
    changed++
  }
  const vc = gradle.match(/versionCode\s+(\d+)/)?.[1]
  const vn = gradle.match(/versionName\s+"([^"]*)"/)?.[1]
  console.log(`[patch-android] build.gradle: versionCode ${vc ?? '?'}, versionName "${vn ?? '?'}"`)
} else {
  console.warn(`[patch-android] ${gradlePath} not found — skipped`)
}

console.log(`[patch-android] done (${changed} file${changed === 1 ? '' : 's'} changed)`)
