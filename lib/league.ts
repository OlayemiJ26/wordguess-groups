import { store } from "./store";
import { getUser, saveUser, User } from "./auth";
import { evaluate, isValidWord, pickWords, Tile } from "./words";
import { Breakdown, scoreWord, ZERO } from "./scoring";
import { MAX_ATTEMPTS, MAX_TIME_SEC } from "./game";

export const MIN_PLAYERS = 4;
export const WIN = 3;
export const DRAW = 1;

export type Schedule = "live" | "daily";
export type LeagueStatus = "open" | "active" | "finished";

export interface Fixture {
  id: string;
  md: number; // matchday, 1-based
  home: string;
  away: string;
  word: string;
}
export interface League {
  code: string;
  name: string;
  ownerId: string;
  schedule: Schedule;
  timeLimit: number;
  vowels: number | null;
  status: LeagueStatus;
  fixtures: Fixture[];
  matchdays: number;
  startDate: string | null; // Europe/London date the league started (yyyy-mm-dd)
  createdAt: number;
}
export interface LPlayer {
  name: string;
  joinedAt: number;
}
export interface MatchResult {
  guesses: string[];
  splits: number[];
  solved: boolean;
  done: boolean;
  timeMs: number | null;
  startedAt: number;
  breakdown: Breakdown;
  points: number;
}

const leagueKey = (c: string) => `league:${c}`;
const playersKey = (c: string) => `league:${c}:players`;
const resultsKey = (c: string) => `league:${c}:results`;
const mkey = (fid: string, uid: string) => `${fid}:${uid}`;

export const londonDate = (t = Date.now()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(t));
const dayNum = (d: string) => Math.round(Date.parse(d + "T00:00:00Z") / 86400000);

/** Daily schedule: 0 on the start day, 1 the next day, ... */
export function dayIndex(l: League) {
  return l.startDate ? dayNum(londonDate()) - dayNum(l.startDate) : -1;
}
export const unlocked = (l: League, f: Fixture) =>
  l.status !== "open" && (l.schedule === "live" || f.md - 1 <= dayIndex(l));

export async function getLeague(code: string): Promise<League | null> {
  const raw = await store.get(leagueKey(code.toUpperCase()));
  return raw ? (JSON.parse(raw) as League) : null;
}
const saveLeague = (l: League) => store.set(leagueKey(l.code), JSON.stringify(l));

export async function getPlayers(code: string): Promise<Record<string, LPlayer>> {
  const all = await store.hgetall(playersKey(code));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.parse(v) as LPlayer]));
}
export async function getResults(code: string): Promise<Record<string, MatchResult>> {
  const all = await store.hgetall(resultsKey(code));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.parse(v) as MatchResult]));
}
const saveResult = (code: string, fid: string, uid: string, r: MatchResult) =>
  store.hset(resultsKey(code), mkey(fid, uid), JSON.stringify(r));

async function addLeagueToUser(user: User, code: string) {
  const fresh = (await getUser(user.id)) ?? user;
  if (!fresh.leagues.includes(code)) {
    fresh.leagues = [code, ...fresh.leagues].slice(0, 100);
    await saveUser(fresh);
  }
}

export async function createLeague(
  user: User,
  opts: { name: string; schedule: Schedule; timeLimit: number; vowels: number | null; play: boolean }
) {
  const name = opts.name.trim().slice(0, 40) || `${user.fullName.split(" ")[0]}'s league`;
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let i = 0; i < 20; i++) {
    const code = Array.from({ length: 6 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
    const league: League = {
      code,
      name,
      ownerId: user.id,
      schedule: opts.schedule === "daily" ? "daily" : "live",
      timeLimit: Math.min(MAX_TIME_SEC, Math.max(30, Math.floor(opts.timeLimit))),
      vowels: opts.vowels,
      status: "open",
      fixtures: [],
      matchdays: 0,
      startDate: null,
      createdAt: Date.now(),
    };
    if (await store.setNX(leagueKey(code), JSON.stringify(league), 60 * 60 * 24 * 365)) {
      await saveLeague(league); // drop the expiry
      if (opts.play) await store.hset(playersKey(code), user.id, JSON.stringify({ name: user.fullName, joinedAt: Date.now() }));
      await addLeagueToUser(user, code);
      return league;
    }
  }
  throw new Error("Could not create a league code, try again");
}

export async function joinLeague(code: string, user: User) {
  const l = await getLeague(code);
  if (!l) throw new Error("No league found with that code");
  const players = await getPlayers(l.code);
  if (players[user.id]) return l;
  if (l.status !== "open") throw new Error("This league has already started");
  if (Object.keys(players).length >= 20) throw new Error("This league is full (20 players max)");
  await store.hset(playersKey(l.code), user.id, JSON.stringify({ name: user.fullName, joinedAt: Date.now() }));
  await addLeagueToUser(user, l.code);
  return l;
}

/** Double round robin, circle method. Second half repeats the first with home and away swapped, like a football league. */
export function makeFixtures(playerIds: string[], words: () => string) {
  const ids: (string | null)[] = [...playerIds].sort(() => Math.random() - 0.5);
  if (ids.length % 2) ids.push(null); // bye
  const n = ids.length;
  const firstLeg: { md: number; home: string; away: string }[] = [];
  let arr = [...ids];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (!a || !b) continue;
      const swap = i === 0 ? r % 2 === 1 : (r + i) % 2 === 1;
      firstLeg.push({ md: r + 1, home: swap ? b : a, away: swap ? a : b });
    }
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }
  const legs = [...firstLeg, ...firstLeg.map((f) => ({ md: f.md + (n - 1), home: f.away, away: f.home }))];
  const fixtures: Fixture[] = legs.map((f, i) => ({ id: `f${i + 1}`, ...f, word: words() }));
  return { fixtures, matchdays: 2 * (n - 1) };
}

export async function startLeague(code: string, user: User) {
  const l = await getLeague(code);
  if (!l) throw new Error("League not found");
  if (l.ownerId !== user.id) throw new Error("Only the organiser can start the league");
  if (l.status !== "open") throw new Error("The league has already started");
  const players = Object.keys(await getPlayers(l.code));
  if (players.length < MIN_PLAYERS) throw new Error(`You need at least ${MIN_PLAYERS} players to start`);
  const count = players.length * (players.length - 1);
  const pool = pickWords(count, l.vowels);
  let i = 0;
  const { fixtures, matchdays } = makeFixtures(players, () => pool[i++]);
  l.fixtures = fixtures;
  l.matchdays = matchdays;
  l.status = "active";
  l.startDate = londonDate();
  await saveLeague(l);
  return l;
}

export async function endLeague(code: string, user: User) {
  const l = await getLeague(code);
  if (!l) throw new Error("League not found");
  if (l.ownerId !== user.id) throw new Error("Only the organiser can end the league");
  l.status = "finished";
  await saveLeague(l);
  return l;
}

export async function removePlayer(code: string, user: User, uid: string) {
  const l = await getLeague(code);
  if (!l) throw new Error("League not found");
  if (l.ownerId !== user.id) throw new Error("Only the organiser can remove players");
  if (l.status !== "open") throw new Error("Players can't be removed after the league starts");
  await store.hdel(playersKey(l.code), uid);
}

export interface MatchState {
  homeDone: boolean;
  awayDone: boolean;
  complete: boolean;
  homePts: number;
  awayPts: number;
}
export function matchState(f: Fixture, results: Record<string, MatchResult>): MatchState {
  const h = results[mkey(f.id, f.home)];
  const a = results[mkey(f.id, f.away)];
  return {
    homeDone: !!h?.done,
    awayDone: !!a?.done,
    complete: !!h?.done && !!a?.done,
    homePts: h?.points ?? 0,
    awayPts: a?.points ?? 0,
  };
}

export async function loadLeague(code: string) {
  const l = await getLeague(code);
  if (!l) return null;
  const [players, results] = await Promise.all([getPlayers(l.code), getResults(l.code)]);
  // apply time limits
  const now = Date.now();
  for (const [k, r] of Object.entries(results)) {
    if (!r.done && r.startedAt && now >= r.startedAt + l.timeLimit * 1000) {
      r.done = true;
      const [fid, uid] = k.split(":");
      await saveResult(l.code, fid, uid, r);
    }
  }
  if (l.status === "active" && l.fixtures.length && l.fixtures.every((f) => matchState(f, results).complete)) {
    l.status = "finished";
    await saveLeague(l);
  }
  return { league: l, players, results };
}

export interface TableRow {
  uid: string;
  name: string;
  P: number;
  W: number;
  D: number;
  L: number;
  GF: number;
  GA: number;
  GD: number;
  Pts: number;
  solved: number;
  solvePts: number;
  speedPts: number;
  attemptPts: number;
  timeMs: number;
  form: ("W" | "D" | "L")[];
}

export function table(l: League, players: Record<string, LPlayer>, results: Record<string, MatchResult>): TableRow[] {
  const rows: Record<string, TableRow> = {};
  for (const [uid, p] of Object.entries(players))
    rows[uid] = { uid, name: p.name, P: 0, W: 0, D: 0, L: 0, GF: 0, GA: 0, GD: 0, Pts: 0, solved: 0, solvePts: 0, speedPts: 0, attemptPts: 0, timeMs: 0, form: [] };
  const ordered = [...l.fixtures].sort((a, b) => a.md - b.md);
  for (const f of ordered) {
    const s = matchState(f, results);
    if (!s.complete) continue;
    const sides: [string, number, number][] = [
      [f.home, s.homePts, s.awayPts],
      [f.away, s.awayPts, s.homePts],
    ];
    for (const [uid, gf, ga] of sides) {
      const row = rows[uid];
      if (!row) continue;
      const r = results[mkey(f.id, uid)];
      row.P++;
      row.GF += gf;
      row.GA += ga;
      if (gf > ga) {
        row.W++;
        row.Pts += WIN;
        row.form.push("W");
      } else if (gf === ga) {
        row.D++;
        row.Pts += DRAW;
        row.form.push("D");
      } else {
        row.L++;
        row.form.push("L");
      }
      row.solvePts += r.breakdown.solve;
      row.speedPts += r.breakdown.speed;
      row.attemptPts += r.breakdown.attempts;
      if (r.solved) {
        row.solved++;
        row.timeMs += r.timeMs ?? 0;
      }
    }
  }
  return Object.values(rows)
    .map((r) => ({ ...r, GD: r.GF - r.GA, form: r.form.slice(-5) }))
    .sort((a, b) => b.Pts - a.Pts || b.GF - a.GF || b.GD - a.GD || a.name.localeCompare(b.name));
}

function fixtureFor(l: League, fid: string, uid: string) {
  const f = l.fixtures.find((x) => x.id === fid);
  if (!f) throw new Error("Match not found");
  if (f.home !== uid && f.away !== uid) throw new Error("This isn't your match");
  if (l.status !== "active") throw new Error(l.status === "open" ? "The league hasn't started yet" : "The league has finished");
  if (!unlocked(l, f)) throw new Error(`Matchday ${f.md} isn't open yet`);
  return f;
}

export async function beginMatch(code: string, fid: string, user: User) {
  const data = await loadLeague(code);
  if (!data) throw new Error("League not found");
  const f = fixtureFor(data.league, fid, user.id);
  if (!data.results[mkey(f.id, user.id)]) {
    const r: MatchResult = { guesses: [], splits: [], solved: false, done: false, timeMs: null, startedAt: Date.now(), breakdown: { ...ZERO }, points: 0 };
    await saveResult(data.league.code, f.id, user.id, r);
  }
}

export async function guessMatch(code: string, fid: string, user: User, guessRaw: string) {
  const data = await loadLeague(code);
  if (!data) throw new Error("League not found");
  const l = data.league;
  const f = fixtureFor(l, fid, user.id);
  const r = data.results[mkey(f.id, user.id)];
  if (!r) throw new Error("Start the match first");
  if (r.done) throw new Error("You've already played this match");
  const guess = guessRaw.toLowerCase().trim();
  if (!isValidWord(guess)) return { invalid: true as const };
  const elapsed = Date.now() - r.startedAt;
  r.guesses.push(guess);
  r.splits.push(elapsed);
  if (guess === f.word) {
    r.solved = true;
    r.done = true;
    r.timeMs = elapsed;
  } else if (r.guesses.length >= MAX_ATTEMPTS) r.done = true;
  r.breakdown = scoreWord(r.solved, r.guesses.length, r.timeMs, l.timeLimit * 1000);
  r.points = r.breakdown.total;
  await saveResult(l.code, f.id, user.id, r);
  return { invalid: false as const };
}

export function sideView(f: Fixture, r: MatchResult | undefined, show: boolean) {
  return {
    started: !!r,
    done: !!r?.done,
    startedAt: r?.startedAt ?? 0,
    // Scores stay hidden with the letters, so an opponent can't see your score before they play
    solved: show ? !!r?.solved : false,
    timeMs: show ? r?.timeMs ?? null : null,
    points: show ? r?.points ?? 0 : 0,
    breakdown: show ? r?.breakdown ?? null : null,
    splits: show ? r?.splits ?? [] : [],
    guesses: show ? r?.guesses ?? [] : [],
    tiles: (show ? r?.guesses ?? [] : []).map((g) => evaluate(g, f.word)) as Tile[][],
  };
}

export { mkey };
