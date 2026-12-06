# WordRush

A five-letter word game with solo play, live group games and head-to-head leagues.

## Modes
- **Solo:** play as a guest, timed, with "See meaning" and words with 0–4 vowels (or any).
- **Group: Together:** the host shares a PIN and everyone plays the same word at the same time.
- **Group: Own pace:** the same words for everyone, but each player moves on when they finish. Each word has its own clock.
- **H2H league:** for signed-in players (full name, email, phone, password).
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
4. Email (Resend, cedarurbandev.com): add these environment variables.
   - `RESEND_API_KEY`: a Resend API key with sending access for cedarurbandev.com.
   - `EMAIL_FROM` (optional): defaults to `WordRush <noreply@cedarurbandev.com>`.
   - `CRON_SECRET`: any long random string. It turns on the daily 7:00 UTC reminder job (`vercel.json` → `/api/cron/daily`).
   - `APP_URL` (optional): the public site address used in email links. It defaults to the Vercel production domain.

Emails sent:
- Welcome on sign-up
- Password reset (link valid for 1 hour)
- "League has started"
- Daily match reminders for daily leagues

Daily leagues can also set a deadline. After it passes, a player who hasn't played forfeits: they lose, and their opponent gets 3 points.

Redis needs no schema or migrations. Keys are created as needed:
- `room:*` keys expire after 24 hours.
- `user:*`, `league:*` and `session:*` hold accounts, leagues and logins. Sessions last 30 days.

## Local development
```bash
npm install
npm run dev
```
Without Redis env vars, data is kept in memory. `WR_TEST_WORDS=crane,lymph,...` fixes the word order for local testing only. Never set it on Vercel.
