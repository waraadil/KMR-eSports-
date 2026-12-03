import type { CapacitorConfig } from '@capacitor/cli';

/**
 * KMR eSports — Capacitor Android shell.
 *
 * This app is FULL-STACK (Next.js server components + API routes + auth +
 * payments + SQLite/libSQL). It cannot be statically exported into an offline
 * WebView, so the Android shell loads a running instance of the web app.
 *
 * Point it at any environment by setting KMR_WEB_URL before `npx cap sync android`:
 *
 *   KMR_WEB_URL=https://kmr.example.com npx cap sync android     # production (HTTPS)
 *   KMR_WEB_URL=http://localhost:3000  npx cap sync android     # local dev
 *   KMR_WEB_URL=http://10.0.2.2:3000   npx cap sync android     # Android emulator → host
 *
 * Default here is localhost for now. On a physical device, `localhost` means
 * the device itself — run `npm run dev` / `npm start` on that same device, or
 * point KMR_WEB_URL at your computer's LAN IP / hosted HTTPS domain.
 */
const WEB_URL = process.env.KMR_WEB_URL ?? 'http://localhost:3000';

// Cleartext (plain HTTP) is only needed for localhost / LAN dev.
// Production must use HTTPS — set KMR_CLEARTEXT=false (default off for https URLs).
const cleartext =
  process.env.KMR_CLEARTEXT !== undefined
    ? process.env.KMR_CLEARTEXT === 'true'
    : WEB_URL.startsWith('http://');

const config: CapacitorConfig = {
  appId: 'gg.kmr.esports',
  appName: 'KMR eSports',
  webDir: 'www',
  server: {
    url: WEB_URL,
    cleartext,
    // Keep the Google OAuth flow inside the app's WebView. Without this the
    // shell bounces accounts.google.com to Chrome, splitting the cookie jar
    // and failing the OAuth state (CSRF) check on the way back.
    allowNavigation: ["accounts.google.com", "*.google.com"],
  },
  android: {
    // Keep the WebView in dark mode to match the app's #07070c background.
    backgroundColor: '#07070c',
  },
};

export default config;
