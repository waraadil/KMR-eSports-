<div align="center">

<img src="docs/banner.svg" alt="KMR eSports — tournament platform for BGMI, Free Fire, Valorant, CODM, EA FC and CS2" width="900" />

**Host and play paid & free tournaments across BGMI, Free Fire MAX, Valorant, Call of Duty: Mobile, EA FC and Counter-Strike 2.**

[**Live site**](https://kmr-e-sports.vercel.app) · [**Android app**](https://github.com/waraadil/KMR-eSports-/releases) · [What you can do](#what-you-can-do) · [Games](#games) · [How a tournament runs](#how-a-tournament-runs) · [FAQ](#faq) · [Tech](#tech)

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
  <sub>Login screen — email or Google sign-in, live lobby card and the season stats strip</sub>
</p>

## What is KMR eSports?

KMR eSports is a full tournament platform for mobile and PC competitive gaming. Every part of running a competition lives in one place: publishing a lobby, collecting entry fees, handing out room details, posting results, crediting winnings and tracking the season table.

- Free and paid lobbies across six games
- Razorpay checkout with server-side payment verification
- In-app wallet with UPI withdrawals
- Season leaderboard with tiers and per-game filters
- Admin control room for creating and running tournaments
- Android app built with Capacitor

## What you can do

### For players

- **Find a lobby** — browse upcoming, live and completed tournaments with entry fee, slot count and schedule.
- **Register in a few taps** — join free lobbies directly or pay the entry fee through Razorpay. A slot is granted only after the payment is verified on the server.
- **Get room details** — registered players see room credentials, match schedule and rules on their dashboard.
- **Track every match** — registrations, results, notifications and match history stay in one place.
- **Use your wallet** — winnings and wallet balance are shown in the dashboard. Request a UPI withdrawal and the admin team settles it.
- **Climb the leaderboard** — every match contributes points to the season standings, with separate views per game and per tournament.
- **Make the profile yours** — change your display name, avatar, bio or password.

### For organizers

The admin control room is the operations side of the platform:

- **Overview** — GMV, payouts, active lobbies and recent activity at a glance.
- **Tournament creation** — set the game, entry fee, slot count, schedule and prize details, then publish or feature the lobby.
- **Match control** — post room details, run the match lifecycle and publish per-map results.
- **Results publisher** — publishing results updates standings, credits prize money to player wallets and notifies players in one step.
- **Wallet operations** — review deposit requests, settle or reject UPI withdrawal requests and handle auto-refund cases.
- **Support tools** — reply to support threads, manage player roles, issue password resets and send push notifications.

## Games

KMR eSports ships with artwork and lobby support for six competitive titles:

- **BGMI**
- **Free Fire MAX**
- **Valorant**
- **Call of Duty: Mobile**
- **EA FC**
- **Counter-Strike 2**

Every lobby carries its own game, entry fee, slot count, schedule and room credentials, so free cups and paid events can run side by side.

## How a tournament runs

1. **Pick a lobby** on the Tournaments page and check its entry fee, slots and start time.
2. **Register** with your account. Paid lobbies go through Razorpay; free lobbies skip payment.
3. **Payment is verified** on the server before a slot is confirmed. If the lobby fills while checkout is in progress, the order is left in an auto-refund state instead of overbooking.
4. **Room details are released** to registered players on their dashboard before the match.
5. **Admins score the match** map by map and publish the results.
6. **Standings and wallets update** — placement points are added to the leaderboard, prize money is credited to the wallet and players are notified.
7. **Withdraw winnings** from the wallet through a UPI withdrawal request, settled by an admin.

## Points and leaderboards

KMR eSports uses PMGC-style placement points plus one point per finish. Points are collected across the season into a leaderboard with player tiers from **Rookie** to **Conqueror**.

The leaderboard supports per-game filters, a podium view for the top three and per-tournament standings. Each tournament also has its own results table.

## Payments and wallet

Everything on the money side is checked server-side:

- Razorpay orders are verified with a signature check before a slot is granted.
- If a lobby fills while a player is still in checkout, the order is marked for auto-refund instead of granting an overbooked slot.
- When payment keys are not configured, the app can run a built-in sandbox gateway with the same order and verification lifecycle for demos.
- Wallet top-ups, prize credits and withdrawal requests are tracked in the wallet, and rejected withdrawals refund the wallet balance.

## Android app

The site is also packaged as an Android app with Capacitor. It loads the same live app, so accounts, wallets, tournaments and the admin panel stay in sync with the browser version.

## FAQ

<details>
<summary><b>Is KMR eSports free to use?</b></summary>

You can host and play both free and paid tournaments. Each lobby shows its entry fee before you register, so free lobbies cost nothing to join.

</details>

<details>
<summary><b>Which games are supported?</b></summary>

BGMI, Free Fire MAX, Valorant, Call of Duty: Mobile, EA FC and Counter-Strike 2.

</details>

<details>
<summary><b>How do I pay an entry fee?</b></summary>

Paid lobbies use Razorpay Checkout for UPI, cards and netbanking. Your slot is confirmed only after the payment is verified on the server.

</details>

<details>
<summary><b>What happens if a lobby fills while I'm paying?</b></summary>

You are not given an overbooked slot. The order is left in an auto-refund state so the payment can be returned.

</details>

<details>
<summary><b>How do I withdraw my winnings?</b></summary>

Winnings are credited to your in-app wallet. From there you can submit a UPI withdrawal request; an admin marks it paid or rejects it, and a rejected request goes back into your wallet.

</details>

<details>
<summary><b>How are leaderboard points calculated?</b></summary>

KMR eSports uses PMGC-style placement points plus one point per finish. Points accumulate into the season leaderboard, and each tournament keeps its own standings.

</details>

<details>
<summary><b>Can I sign in with Google?</b></summary>

Yes. You can create an account with email and password, or continue with Google. First-time Google users get a player profile automatically.

</details>

<details>
<summary><b>Is there an Android app?</b></summary>

Yes — a Capacitor Android shell wraps the live site, so the same account, wallet and tournaments are available there.

</details>

## Tech

| Layer      | Choice                                                         |
| ---------- | -------------------------------------------------------------- |
| Framework  | Next.js 14 (App Router, RSC + route handlers)                  |
| Language   | TypeScript                                                     |
| Styling    | Tailwind CSS, Framer Motion, per-page accent themes            |
| Database   | SQLite via libSQL / Turso                                      |
| Auth       | Email + password (bcrypt), Google sign-in, JWT httpOnly cookies |
| Payments   | Razorpay Checkout + REST, HMAC-SHA256 verification             |
| Mobile     | Capacitor Android shell                                        |

## License

MIT — see [LICENSE](LICENSE).
