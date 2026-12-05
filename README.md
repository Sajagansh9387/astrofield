# AstroField — observing field companion

AstroField is an offline-first Android app for stargazing, built with React 19, TypeScript, Vite, Tailwind CSS v4 and Capacitor 8. It:

- forecasts the best nights over the next 14 days;
- scores sky conditions from 0 to 100;
- picks tonight's best targets for your gear, with step-by-step star-hops;
- shows a continuous timeline of every sky event through 2036 (extendable to 2050), with mission-style T-minus countdowns and calendar export;
- has a Solar System view: an orrery you can scrub or play forward to 2036, a planet ephemeris table, Moon and Sun panels and a mission clock (UTC, local, sidereal time, Julian Date);
- keeps an observing logbook;
- updates its own data and app code over the internet.

The layout adapts to phones in portrait and to 16:10 landscape screens (tablets, phones turned sideways, desktops), where a navigation rail and multi-column dashboards replace the bottom bar.

The astronomy is computed on the phone with `astronomy-engine`, so the app keeps working without a signal. Weather comes from Open-Meteo and is cached, so the last forecast still shows when you are offline.

---

## 1. Quick start

Requirements:

- Node 22 or newer (Node 20.19 or newer also works).
- For the APK: JDK 21 and the Android SDK (API 36). Installing Android Studio gives you both.

```bash
npm install
npm run dev              # http://localhost:5173 — the full app runs in a desktop/mobile browser
```

### Build the Android APK locally

```bash
npm install
npm run build                       # type-check + production web build → dist/
npx cap add android                 # first time only (creates android/)
npx cap sync                        # copy dist/ + plugins into the native project
node scripts/patch-android.mjs      # permissions + versionCode (idempotent; run after every sync)
cd android && ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Shortcuts:

| Script | Command | What it does |
|---|---|---|
| `npm run cap:add` | `cap add android && patch` | Creates the Android project and patches it in one step. |
| `npm run cap:sync` | `cap sync android && patch` | Syncs the web build into Android and patches it. |
| `npm run android:debug` | build → sync → `assembleDebug` | Builds the debug APK in one go. |
| `npm run ota:pack` | `node scripts/make-ota.mjs` | Writes `ota/bundle.zip` and `ota/version.json`, and copies in the APK if one exists. |

Install the APK on a phone with `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`. You can also copy the file to the phone and open it there.

`scripts/patch-android.mjs` adds these Android permissions and settings:

- `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION`, for the GPS button;
- `VIBRATE`, for the dark-adaptation timer;
- legacy storage permissions on Android 10 and older, for saving logbook exports;
- an optional GPS hardware feature, so phones without GPS can still install the app.

It also sets `versionCode` and `versionName` from the `ANDROID_VERSION_CODE` and `ANDROID_VERSION_NAME` environment variables.

---

## 2. How the app updates itself

The app has two layers of updates.

```
push to main ──► GitHub Actions (.github/workflows/build-and-ota.yml)
                   ├─ npm run build          (build number baked in)
                   ├─ cap sync + patch + ./gradlew assembleDebug
                   ├─ scripts/make-ota.mjs   → bundle.zip (sha256) + version.json
                   ├─ GitHub Release  build-N   [app-debug.apk, bundle.zip, version.json]
                   └─ force-push version.json → branch `ota`
                                                    │
installed app ◄── polls raw.githubusercontent.com/<owner>/<repo>/ota/version.json
```

**Layer 1 — web bundle over the air** (`@capawesome/capacitor-live-update`):

- **Rollback protection.** `LiveUpdate.ready()` runs on every launch. With `readyTimeout: 10000`, a new bundle that fails to start is rolled back automatically. `autoBlockRolledBackBundles` keeps a bad bundle from being installed again.
- **Downloading updates.** When `version.json` lists a newer `buildNumber`, the app:
  1. downloads `bundle.zip`;
  2. checks it against the SHA-256 checksum in the manifest;
  3. stages it with `setNextBundle`;
  4. shows an **"Update ready — Restart"** banner.

  If you skip the restart, the update applies on the next launch.
- **Native compatibility.** The manifest field `minNativeVersionCode` stops a web bundle from reaching an APK that is too old for it. Raise the repo variable `MIN_NATIVE_VERSION_CODE` whenever you add or upgrade a native plugin.
- **Capawesome Cloud (optional).** `autoUpdateStrategy: 'background'` also handles Capawesome Cloud updates. Set the repo variable `CAPAWESOME_APP_ID` and the secret `CAPAWESOME_TOKEN`, and CI uploads each bundle there as well. Without an app ID the plugin's background updates stay idle, and the self-hosted GitHub flow does the work.

**Layer 2 — new APKs.** When `version.json` lists an APK with a higher `versionCode` than the installed one, the app shows a one-tap banner that downloads it from GitHub Releases. You can always get the newest APK from `https://github.com/<owner>/<repo>/releases/latest/download/app-debug.apk`.

To check by hand, open **Progress → Check for App & Data Updates**. The app also checks on launch, when it resumes, and when the connection comes back.

### Repository setup (once)

1. Push this project to a **public** GitHub repository with `main` as the default branch.
   - The app reads `raw.githubusercontent.com` and release downloads without signing in, so it cannot reach a private repo.
   - If the repo must be private, host the files elsewhere: set `OTA_BASE_URL` for `make-ota.mjs` and change the manifest URL in **Progress → Settings**.
2. In **Settings → Actions → General → Workflow permissions**, choose **Read and write permissions**. The workflow needs this to create releases and push the `ota` branch.
3. **Recommended:** give every build the same debug signing key. Android only installs an update over an APK signed with the same key, and each CI runner otherwise makes its own debug key. Create a key once and store it as a secret:

   ```bash
   keytool -genkeypair -v -keystore debug.keystore -storepass android -alias androiddebugkey \
     -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
   base64 -w0 debug.keystore      # macOS: base64 -i debug.keystore
   ```

   Save the output as the repository secret `DEBUG_KEYSTORE_BASE64`. Keep the keystore out of git.

   - CI writes the key to a file and sets `DEBUG_KEYSTORE_PATH`. `patch-android.mjs` makes Gradle sign debug builds with that file.
   - The **Verify APK signing key** step fails the build if the APK ends up signed with any other key.
   - Without the secret, CI generates one key and keeps it in the Actions cache. If that cache expires, you have to uninstall the app once before the next APK will install.
   - To sign local builds with the same key, so they install over CI builds, run:

     ```bash
     DEBUG_KEYSTORE_PATH=/path/to/debug.keystore ./gradlew assembleDebug
     ```
4. Optional repository **variables**:
   - `MIN_NATIVE_VERSION_CODE` (default `1`)
   - `CAPAWESOME_APP_ID`
   - `KEEP_RELEASES`: how many `build-*` releases to keep (default `10`). Older ones and their tags are deleted after each build. Set it to `0` to keep everything.
5. The app's default update URLs are built from `VITE_GITHUB_REPO`, which CI sets to `owner/repo`. For local builds, set it yourself so your APK points at your own repo:

   ```bash
   VITE_GITHUB_REPO=you/astrofield npm run build
   ```

Every push to `main` then gives you:

- a GitHub Release `build-N` containing `app-debug.apk`, `bundle.zip` and `version.json`;
- an updated `ota/version.json`;
- the same files as a workflow artifact.

The run number is the APK `versionCode` and the web `buildNumber`, so builds always count upward.

Builds made locally have build number `0` unless you set `BUILD_NUMBER`. A build-0 app installs over-the-air updates only when you tap the update button yourself, so a development build is never silently replaced.

---

## 3. Event & deep-sky database

There are two sources of events.

- **Computed on the phone** (`src/services/eventEngine.ts`), for any year from 2026 to 2050. The engine runs in a Web Worker (`events.worker.ts`, driven by `eventClient.ts`), so the "To 2036" timeline streams in year by year without blocking the UI; years you jump to are computed first, and results are cached per location. Events include:
  - lunar and solar eclipses, with local visibility and the point of greatest eclipse;
  - transits of Mercury;
  - planetary oppositions and greatest elongations;
  - conjunctions closer than 3°, and planets passing Aldebaran, Regulus, Spica, Antares, the Pleiades and the Beehive;
  - the Moon passing those stars and clusters, worked out for your own location, including lunar occultations with local disappearance and reappearance times;
  - lunar occultations of the planets as seen from your location (and a note when one is visible elsewhere on Earth);
  - Venus at greatest brilliancy, and Mars' closest approach at each opposition;
  - Earth at perihelion and aphelion;
  - planetary stationary points (the start and end of retrograde loops) for Venus, Mars, Jupiter and Saturn;
  - equinoxes and solstices;
  - full and new moons, supermoons and blue moons;
  - peaks of 32 meteor showers (13 major, 19 minor, from the IMO working list), rated for how much the Moon will interfere.
- **Curated data** (`src/data/events.json`): comets, mission milestones (Lucy's Trojan flybys, Europa Clipper and JUICE at Jupiter, Psyche, Dragonfly…) and asteroid flybys such as Apophis in 2029, plus 138 deep-sky objects with star-hop directions. This includes all 110 Messier objects.
- **Extended catalogue** (`src/data/catalog.json`): about 770 more NGC, IC and other objects, including every Caldwell object. It is loaded in the background after start-up and merged under the curated entries, so a curated entry with the same id always wins. The selection covers:
  - galaxies to magnitude 11;
  - open clusters to 9.5;
  - globular clusters to 11;
  - planetary nebulae to 12;
  - bright nebulae to 10;
  - named objects to 12.

  It ships inside the app and its OTA bundle, not the synced database, so syncs stay small. The app writes its own star-hop instructions for these objects from the nearest bright stars.

**Catalogue credit:** the extended catalogue is derived from [OpenNGC](https://github.com/mattiaverga/OpenNGC) by Mattia Verga, licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `src/data/catalog.json` is shared under the same licence.

### Updating the curated data

The app ships with `events.json` built in. It syncs a newer copy from **Progress → Remote database URL**, which defaults to `https://raw.githubusercontent.com/<owner>/<repo>/main/src/data/events.json`. To update it:

1. edit `src/data/events.json`;
2. bump `dataVersion`;
3. push.

Phones pick up the change on their next sync. Syncs happen automatically when the data is more than 6 hours old, or when you tap **Sync now**. The **Synced** indicator shows the result. A malformed file is rejected, and the app keeps the last good copy.

Event entry:

```json
{
  "id": "comet-xyz-2031",             // unique; an id that already exists replaces the built-in entry
  "title": "Comet XYZ near perihelion",
  "category": "comet",                 // comet | mission | deepsky | eclipse | meteor | conjunction | moon | season | other
  "date": "2031-03-14T20:00:00Z",      // ISO 8601, UTC
  "endDate": "2031-04-02T00:00:00Z",   // optional: visibility window
  "dateConfidence": "approximate",     // exact | approximate
  "description": "Up to mag 5 low in the west after dusk…",
  "ra": 23.5, "dec": 12.0,             // optional: J2000 RA (decimal hours) and Dec (degrees), for altitude/visibility
  "mag": 5.0,                          // optional
  "gear": ["binoculars", "telescope"], // optional: naked | binoculars | telescope
  "link": "https://…"                  // optional, https only
}
```

Deep-sky entry:

```json
{ "id": "M42", "name": "Orion Nebula", "type": "Emission Nebula", "con": "Ori", "ra": 5.588, "dec": -5.39,
  "mag": 4.0, "sizeArcmin": 85, "size": "85′×60′", "showpiece": 10, "gear": ["naked", "binoculars", "telescope"],
  "catalog": "Messier", "alias": "optional", "hop": "From Orion's Belt drop south to the Sword…" }
```

---

## 4. How things are scored

**Observing Score (0–100).** The score is worked out for each 20-minute step while the Sun is more than 18° below the horizon. It uses these weights:

| Factor | Weight |
|---|---|
| Cloud cover | 38% |
| Moon (phase × altitude) | 22% |
| Bortle class | 18% |
| Transparency (visibility + humidity) | 14% |
| Wind | 8% |

- Cloud also acts as a gate: an overcast hour cannot score well, however good the other factors are.
- The night's score is the average of its best two hours and of the whole dark period.
- The labels are Prime (85–100), Good (65–84), Fair (40–64) and Poor (0–39).
- The best window is the longest stretch of steps that stays within 12 points of the night's peak.
- Dew and wind alerts come from the gap between temperature and dew point, and from wind speed.

**Hot targets.** Planets, the Moon, meteor radiants and every deep-sky object are ranked for the selected night. The ranking takes into account:

- the faintest stars you can see under your Bortle class;
- how much more your gear shows than the naked eye;
- the Moon's brightness and its distance from the target;
- how low the target is in the sky;
- how large the target is.

Each target card gives:

- its peak time, compass bearing and altitude;
- how it looks through each kind of gear;
- star-hop directions measured in fists (one fist ≈ 10°).

---

## 5. Project layout

```
src/
  services/weatherForecastService.ts  Open-Meteo fetch + cache, Observing Score, best windows, alerts
  services/eventEngine.ts             pure algorithmic event engine (any year 2026–2050)
  services/events.worker.ts, eventClient.ts   Web Worker + priority queue / cache in front of the engine
  services/eventDatabase.ts           bundled + remote event database: sync, validation, merge
  services/appUpdater.ts              LiveUpdate.ready(), OTA staging, version.json / APK checker
  lib/astro.ts, lib/targets.ts, lib/meteors.ts, lib/time.ts   astronomy, ranking, time-zone helpers
  state/AppContext.tsx                settings, location, weather, forecast, log, sync
  tabs/                               Tonight · Events · Sky Map · Planets · Logbook · Progress
  components/                         gauge, 14-night strip, hourly timeline, sky dome, banners…
  data/events.json, catalog.json (OpenNGC subset), stars.ts, meteorShowers.ts
scripts/patch-android.mjs, scripts/make-ota.mjs
.github/workflows/build-and-ota.yml
```

**Red-light mode.**

- The **Red** button switches every colour to deep red (`#000` background, `#0d0101` cards, `#3d0808` borders, `#ff3333` text), so the screen won't spoil your night vision.
- The sky map, charts and banners switch too.
- The setting is applied before the first frame is drawn, so the app never flashes white.

**Privacy.**

- Location stays on the device.
- The app makes only three kinds of request:
  - your coordinates to Open-Meteo, for the forecast;
  - a read of the database JSON;
  - a read of the update manifest.

---

## 6. Credits & licences

- **Ephemerides:** [astronomy-engine](https://github.com/cosinekitty/astronomy) by Don Cross (MIT).
- **Weather:** [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).
- **Extended deep-sky catalogue** (`src/data/catalog.json`): derived from [OpenNGC](https://github.com/mattiaverga/OpenNGC) by Mattia Verga, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The derived file is shared under the same licence.
- **Star field, guide-star positions and constellation figures** (`src/data/sky.json`, `src/data/stars.ts`): derived from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn. Its star data comes from the XHIP catalogue (Anderson & Francis 2012), and its figures follow the IAU constellation charts. Licence:

  > Copyright (c) 2015, Olaf Frohn. All rights reserved.
  >
  > Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
  >
  > 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
  > 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
  > 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
  >
  > THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
- **Meteor showers:** the International Meteor Organization working list.
- **Fonts:** [Inter](https://github.com/rsms/inter) by Rasmus Andersson and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), both under the SIL Open Font License 1.1 (full texts in `public/licenses/`).
