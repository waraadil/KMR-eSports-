<div align="center">

<img src="docs/banner.svg" alt="KMR eSports — tournament platform for BGMI, Free Fire, Valorant, CODM, EA FC and CS2" width="900" />

**Host and play paid & free tournaments across BGMI, Free Fire MAX, Valorant, Call of Duty: Mobile, EA FC and Counter-Strike 2.**

[**Live site**](https://kmr-e-sports.vercel.app) · [Features](#features) · [Tech](#tech) · [Getting started](#getting-started) · [Android](#point-the-android-app-at-it) · [Deploy](#deploy-to-vercel)

![Next.js 14](https://img.shields.io/badge/Next.js-14-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Turso / libSQL](https://img.shields.io/badge/Turso_%2F_libSQL-SQLite-2563EB?style=for-the-badge&logo=sqlite&logoColor=white)
![Razorpay](https://img.shields.io/badge/Razorpay-Payments-0C2451?style=for-the-badge&logo=razorpay&logoColor=white)
![Capacitor Android](https://img.shields.io/badge/Capacitor-Android-119EFF?style=for-the-badge&logo=capacitor&logoColor=white)
![License MIT](https://img.shields.io/badge/License-MIT-c8ff2e?style=for-the-badge&logo=opensourceinitiative&logoColor=black)

</div>

<p align="center">
  <img src="docs/login.webp" alt="KMR eSports login screen" width="820" />
  <br />
  <sub>Login screen — Google and email sign-in, live lobby card, and the season stats strip</sub>
</p>

A production-grade, full-stack competitive gaming tournament platform. Everything from the lobby lifecycle and Razorpay checkout to the points table, wallet and admin control room is in this repo.

## Features

- **Tournament engine** — create, feature, and run lobbies with slots, entry fees, room credentials, match schedules and live/upcoming/completed lifecycle.
- **Payments** — Razorpay order + signature-verified checkout (drops into a built-in sandbox gateway with the same lifecycle when keys aren't configured). Escrow-style: slot is granted only after server-side verification; auto-refund state if a lobby fills mid-checkout.
- **Points table & leaderboard** — PMGC-style placement points + 1 pt per finish, aggregated into a season leaderboard with tiers (Rookie → Conqueror), per-game filters, podium view and per-tournament standings.
- **Player dashboard** — wallet with ring chart and UPI withdrawals, match schedule, registrations, result history, notifications.
- **Player profiles** — change display name, upload an avatar, edit bio/color and password at `/profile` (avatar shown in the navbar and on the leaderboard).
- **Android app** — Capacitor shell (`gg.kmr.esports`) loading the hosted site; see [`ANDROID.md`](ANDROID.md) for the toolchain and release build.
- **Admin control room** — overview KPIs (GMV, payouts, lobbies), one-click lifecycle controls, tournament creation form, and a results publisher that atomically writes standings, credits prize money and notifies players.
- **Auth** — credentials auth with bcrypt hashing, JWT sessions (httpOnly cookies), route protection via middleware, rate-limited auth endpoints.

## Tech

| Layer      | Choice                                                        |
| ---------- | ------------------------------------------------------------- |
| Framework  | Next.js 14 (App Router, RSC + route handlers)                 |
| Styling    | Tailwind CSS, custom per-page accent themes, Framer Motion    |
| Database   | SQLite via libSQL — local file in dev, hosted Turso in production      |
| Auth       | jose JWT + bcryptjs, httpOnly session cookie                  |
| Payments   | Razorpay REST + Checkout.js, HMAC-SHA256 verification         |
| Fonts      | Unbounded (display), Space Grotesk (UI), Chakra Petch (labels)|

## Getting started

```bash
npm install
npm run db:seed      # creates ./data/kmr.db with the game catalog + admin account
npm run dev
```

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2Fwaraadil%2FKMR-eSports-)

1. Click the button (or open **Vercel → Add New → Project → Import** `waraadil/KMR-eSports-`).
2. Vercel auto-detects Next.js — no build settings to change.
3. Add environment variables before deploying:
   - `AUTH_SECRET` = any long random string (e.g. `openssl rand -hex 32`)
   - `DATABASE_URL` + `DATABASE_AUTH_TOKEN` = from a free [Turso](https://turso.tech) database (see below)
4. Deploy. The app creates its tables and seeds the catalog automatically on first request. Every push to `main` auto-deploys afterwards.

> Production runs over HTTPS, so secure session cookies work as designed — leave `KMR_INSECURE_HTTP` **unset** on Vercel. `AUTH_SECRET` is required: the app refuses to sign sessions without it in production.

### Point the Android app at it

Once the site is live, rebuild the Capacitor shell against it (see `ANDROID.md`):

```bash
KMR_WEB_URL=https://your-domain.vercel.app npm run cap:sync
npm run android:build:arm64     # or android:build on x86-64 hosts
```

The APK then loads the hosted app; no `KMR_CLEARTEXT` needed for HTTPS.

**Why Turso:** serverless instances each get a throwaway filesystem, so accounts registered on one instance would vanish on the next request (this was the "login doesn't work" bug). Turso hosts the same SQLite engine remotely — one persistent database shared by every instance, zero code dialect changes. Create it in ~3 minutes:

```bash
# https://turso.tech → sign up (GitHub login works) → then:
brew install turso        # or: curl -sSfL https://get.tur.so/install.sh | bash
turso db create kmr-esports
turso db show kmr-esports --url          # → libsql://kmr-esports-….turso.io  = DATABASE_URL
turso db tokens create kmr-esports       # → token = DATABASE_AUTH_TOKEN
```

(Or create the database from the Turso web dashboard and copy the URL + token from there.)

**Admin account:** set `ADMIN_EMAIL` and `ADMIN_PASSWORD` env vars before the first request — the seed creates that account as ADMIN. Or register normally on the site, then promote yourself with one SQL statement (`turso db shell kmr-esports` → `UPDATE users SET role='ADMIN' WHERE email='you@example.com';`) and log out/in.


Accounts: one admin is seeded (`admin@kmr.gg` by default — override with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars before first seed). Players sign up themselves at `/register`; only admins can host tournaments.

## Going live with real payments

1. Create a Razorpay account → get **Key ID** and **Key Secret**.
2. Copy `.env.example` to `.env.local` and fill in `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, plus a strong `AUTH_SECRET`.
3. Add a webhook in the Razorpay dashboard: URL `https://<your-domain>/api/payments/webhook`, copy the signing secret into `RAZORPAY_WEBHOOK_SECRET`. This is what grants the slot if a player pays and closes the tab before checkout returns.
4. Redeploy/restart — the checkout automatically switches from sandbox to the real gateway (UPI, cards, netbanking via Razorpay Checkout).

## Google sign-in

Players can log in with Google in addition to email/password. One-time setup:

1. Go to [Google Cloud Console](https://console.cloud.google.com) → create a project (e.g. `kmr-esports`).
2. **APIs & Services → OAuth consent screen** → External → fill app name + your email → Save.
3. **Credentials → Create Credentials → OAuth Client ID** → type **Web**.
4. Under **Authorized redirect URIs** add:
   - `https://<your-vercel-domain>/api/auth/google/callback`
   - `http://localhost:3000/api/auth/google/callback` (for local dev)
5. Copy the **Client ID** and **Client Secret** into env vars `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (Vercel → Settings → Environment Variables for production).
6. Redeploy. A "Continue with Google" button appears on the login and register pages. First-time Google users get a player profile created automatically; a Google account whose email matches an existing password account logs into that account.

## Project layout

```
src/
  app/                 # routes: /, /tournaments, /leaderboard, /dashboard, /admin, /login, /register, /api/*
  components/          # site chrome, cards, payment modal, dashboard & admin widgets
  db/                  # schema, connection, queries, seed
  lib/                 # auth, jwt, payments, points system, validators, rate limiting
public/assets/         # generated key art for games, hero and trophy
```

## Tests

```bash
npm run test          # Vitest unit suite
npm run test:e2e      # end-to-end suite
```

## License

MIT — see [LICENSE](LICENSE).
