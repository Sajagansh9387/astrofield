/// <reference types="@capawesome/capacitor-live-update" />
import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Capacitor configuration for the AstroField Android app.
 *
 * Live updates (OTA):
 *  - `autoUpdateStrategy: 'background'` lets the Capawesome plugin check for, download and stage new
 *    web bundles at startup/resume when a Capawesome Cloud app ID is configured (CAPAWESOME_APP_ID).
 *  - Independently of Capawesome Cloud, src/services/appUpdater.ts downloads self-hosted bundles that
 *    the GitHub Actions workflow publishes to GitHub Releases (see version.json).
 *  - `readyTimeout` gives automatic rollback protection: if a new bundle fails to call
 *    LiveUpdate.ready() within 10 s, the plugin reverts to the last working (built-in) bundle.
 */
const config: CapacitorConfig = {
  appId: 'com.astrofield.companion',
  appName: 'AstroField',
  webDir: 'dist',
  backgroundColor: '#000000',
  android: {
    backgroundColor: '#000000',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      style: 'DARK',
      initialViewportFitValueHint: 'cover',
    },
    LiveUpdate: {
      appId: process.env.CAPAWESOME_APP_ID || undefined,
      autoUpdateStrategy: 'background',
      autoDeleteBundles: true,
      autoBlockRolledBackBundles: true,
      readyTimeout: 10000,
      defaultChannel: 'production',
    },
  },
}

export default config
