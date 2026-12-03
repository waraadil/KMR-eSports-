# KMR eSports — Android (Capacitor 9)

Native Android shell around the **full-stack** Next.js app. It can't be
statically exported, so the WebView loads a **running** instance; point it at a
hosted **HTTPS** backend for anything real.

- appId `gg.kmr.esports` · appName **KMR eSports** · minSdk 26 · target/compileSdk 37
- `capacitor.config.ts` · generated project in `android/` (commit source; artifacts gitignored)

## Backend URL
```bash
# dev on a phone: run Next on the same device/LAN, NOT bare localhost on a physical phone
KMR_WEB_URL=http://<ip-or-host>:3000 npx cap sync android   # here: npm run cap:sync
KMR_WEB_URL=http://10.0.2.2:3000   npm run cap:sync        # emulator → host
KMR_WEB_URL=https://your.domain   npm run cap:sync         # production HTTPS (KMR_CLEARTEXT=false)
```
On a **physical device `localhost` = the device itself.** Production needs **HTTPS**
(secure session cookies; `KMR_INSECURE_HTTP=1` only for throwaway HTTP testing).

## Toolchain
Java 17+ (we use **21**); `ANDROID_HOME` + `platform-tools`, `platforms;android-37.0`,
`build-tools;37.0.0`; Gradle 9.8.2 wrapper. On this Android/arm64 sandbox there's
no `/usr/bin/env`, `node_modules` is `noexec`, `opencode` CLI isn't on PATH, and
`npm ci` on `os=android` fails on `@libsql` — **run installs + the web build on
Linux/macOS/Windows, not on-device.**

## Build
```bash
npm ci
npm run cap:sync            # sync web + plugins (Capacitor CLI via node, not npx here)
npm run android:build       # assembleDebug  → android/app/build/outputs/apk/debug/app-debug.apk
# install: adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

### arm64 Android-only (this sandbox)
AGP ships an **x86-64 aapt2**; on aarch64 Android it can't exec. An arm64 `aapt2`
(`$PREFIX/bin/aapt2`, 2.20) is available:
```bash
npm run android:build:arm64     # -Pandroid.aapt2FromMavenOverride=$PREFIX/bin/aapt2
```
It builds, but emits `aapt2 E No package ID 7f…` noise vs AGP's aapt2 9.4.1.
**Prefer a Linux/x86_64 build (or Android Studio) without the override for releases.**

## Native shell
- `@capacitor/app`: Android **back button** (history back / `App.minimizeApp()`) + resume `router.refresh()`.
- `@capacitor/core` `Capacitor.isNativePlatform()`: **no service worker** inside the shell; PWA SW unchanged on web.
- Edge-to-edge + `viewport-fit=cover`; safe-area insets recommended. `userScalable` left on (a11y).
- `cleartext` **off** for production HTTPS; `android.permission.INTERNET`; `network_security_config`.
- `PAYMENTS_MOCK` must stay unset in production (real Razorpay); see `MOBILE.md` real-money-gaming notes.

## Not generated yet
- **App icon + splash** (Capacitor template). `npx @capacitor/assets generate` from `public/icons/icon-512.png` + maskable.
- **Signed release** (`keystore`, `signingConfigs`, `assembleRelease`/`bundleRelease`, `apksigner`; `keystore.properties` gitignored).
- `applicationId`/`versionCode`/`versionName` bumping, Play listing, **real-money gaming** + 18+ + privacy.

shortcut: remote-URL shell; a fully offline native app would need Node-on-Android + bundled backend — not done.
