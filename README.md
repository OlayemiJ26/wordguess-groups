# WordRush

A five-letter word game with solo play, live group games and head-to-head leagues.

## Modes
- **Solo:** play as a guest, timed, with "See meaning" and words with 0–4 vowels (or any).
- **Group: Together:** the host shares a PIN and everyone plays the same word at the same time.
- **Group: Own pace:** the same words for everyone, but each player moves on when they finish. Each word has its own clock.
- **H2H league:** players join with their full name and get a personal 4-digit PIN. A cookie remembers them on that device. On another device they sign in with name + PIN, or with their personal link. The organiser can look up PINs.
  - Double round robin, first legs then second legs, with at least 4 players.
  - Win 3, draw 1, loss 0. Word points count as goals for and decide ties.
  - Schedules: **On the spot** (every match open at once) or **Daily** (one matchday opens at midnight UK time).

All modes have a live leaderboard (summary and detailed views) and per-player word history with spoiler protection. The rules are on `/how-to-play`.

## Scoring (per word, max 1,000)
- Solve bonus: 400
- Speed: 0–300, falling in a straight line to 0 at the time limit
- Attempts: 300 / 250 / 200 / 150 / 100 / 50 for guesses 1–6

A word that isn't solved scores 0.

## Deploy on Vercel
1. Import the repo. The framework is pinned to Next.js in `vercel.json`.
2. In the project's Storage tab, add **Upstash for Redis** and connect it. It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Set Settings → Deployment Protection → Vercel Authentication to **Disabled**, so invite links are public.

Redis needs no schema or migrations. Keys are created as needed:
- `room:*` keys expire after 24 hours.
- `league:*` holds leagues and their players and results. `lsession:*` holds device sign-ins (they last 1 year).

## Local development
```bash
npm install
npm run dev
```
Without Redis env vars, data is kept in memory. `WR_TEST_WORDS=crane,lymph,...` fixes the word order for local testing only. Never set it on Vercel.

## Notifications (web push)
- Players turn them on with 🔔 in group games and leagues. A service worker (`public/sw.js`) shows them.
- Keys are generated automatically on first use and stored in Redis under `push:vapid`. To use your own, set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
- Device subscriptions are stored in `push:room:<pin>` (they expire after 24 hours) and `push:league:<code>`.
- Vercel Cron calls `/api/cron/daily` at 07:00 UTC to send each daily league's morning "matchday open" and last-day notices, once per day. Setting `CRON_SECRET` is optional and locks the endpoint.
- Turn reminders: when one player has played a league match and the other hasn't, the other player is reminded every 6 hours until they play, the deadline passes or the league ends. `/api/cron/reminders` checks every 2 hours. The Hobby plan allows each cron job to run only once a day, so `vercel.json` lists 12 daily jobs. The check also runs (at most every 10 minutes) whenever someone opens the league. Running leagues are found by scanning `league:*` keys.
- iPhone and iPad need the site added to the Home Screen first (iOS 16.4+).
