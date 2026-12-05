# WordRush

A five-letter word guessing game with solo play and Kahoot-style live group games.

- **Solo (guest):** enter a name, guess the word in 6 tries, timed, with a "See meaning" button. Choose words with 0–4 vowels (or any). Every solo game is logged server-side with name, word, attempts and time.
- **Group games:** a host picks the number of rounds (1–20), time per round (1–10 min) and word type, then shares a 6-digit PIN. Everyone gets the same word each round. Guesses are checked on the server; time and attempts are recorded per player, and a live leaderboard is shown after every round, with a podium at the end.
- **Words:** about 2,300 common answer words and about 12,700 accepted guesses. Guesses that aren't real English words are rejected.
- **Scoring:** for a solved word, 500–1000 points for speed, plus 100 for each unused guess.

## Deploy on Vercel

1. Import this repo in Vercel (framework preset: Next.js). No settings need changing.
2. In the project's **Storage** tab, add **Upstash for Redis** (free tier) and connect it to the project. Vercel sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.
3. Redeploy. Group games now work.

Solo play works without Redis. Group games need it.

## Local development

```bash
npm install
npm run dev
```

Locally, without Redis env vars, data is held in memory.

Definitions come from the free [dictionaryapi.dev](https://dictionaryapi.dev). Word lists come from SCOWL (`wordlist-english`) and `an-array-of-english-words`.
