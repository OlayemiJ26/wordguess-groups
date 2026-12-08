import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { store } from "./store";
import { evaluate, isValidWord, pickWords, Tile } from "./words";
import { Breakdown, scoreWord, ZERO } from "./scoring";
import { MAX_ATTEMPTS, MAX_TIME_SEC } from "./game";
import { after } from "next/server";
import { notify, notifyEach, once, Note } from "./push";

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
  /**
   * Daily leagues only. null = missed matches can be played any time.
   * 0 = must be played on the day the matchday opens, 1 = within 2 days, and so on.
   * After the deadline, a player who hasn't played loses the match (forfeit).
   */
  deadlineDays: number | null;
  createdAt: number;
  endedEarly?: boolean; // the organiser ended it before every match was played
}
/** Everyone in a league: players, plus the organiser even if they aren't playing. */
export interface Member {
  name: string; // full name, unique within the league
  joinedAt: number;
  playing: boolean;
  pin: string; // 4-digit personal PIN, used to sign back in on another device
  key: string; // secret for the personal sign-in link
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
  forfeit?: boolean;
  doneAt?: number; // when the player finished (for "your opponent is waiting" reminders)
}

const leagueKey = (c: string) => `league:${c}`;
const membersKey = (c: string) => `league:${c}:players`;
const resultsKey = (c: string) => `league:${c}:results`;
const sessionKey = (t: string) => `lsession:${t}`;
const failKey = (c: string, uid: string) => `lfail:${c}:${uid}`;
const mkey = (fid: string, uid: string) => `${fid}:${uid}`;
const cookieName = (c: string) => `wrl_${c}`;
const YEAR = 60 * 60 * 24 * 365;

export const londonDate = (t = Date.now()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(t));
const dayNum = (d: string) => Math.round(Date.parse(d + "T00:00:00Z") / 86400000);

/** Daily schedule: 0 on the start day, 1 the next day, ... */
export function dayIndex(l: League) {
  return l.startDate ? dayNum(londonDate()) - dayNum(l.startDate) : -1;
}
export const unlocked = (l: League, f: Fixture) =>
  l.status !== "open" && (l.schedule === "live" || f.md - 1 <= dayIndex(l));

const hasDeadline = (l: League) => l.schedule === "daily" && l.deadlineDays !== null && l.deadlineDays !== undefined;
/** Last London date a fixture can be played on, or null if there's no deadline. */
export function deadlineDate(l: League, f: Fixture) {
  if (!hasDeadline(l) || !l.startDate) return null;
  const d = new Date(Date.parse(l.startDate + "T12:00:00Z") + (f.md - 1 + (l.deadlineDays ?? 0)) * 86400000);
  return d.toISOString().slice(0, 10);
}
export const deadlinePassed = (l: League, f: Fixture) =>
  hasDeadline(l) && l.status !== "open" && dayIndex(l) > f.md - 1 + (l.deadlineDays ?? 0);

export async function getLeague(code: string): Promise<League | null> {
  const raw = await store.get(leagueKey(code.toUpperCase()));
  return raw ? (JSON.parse(raw) as League) : null;
}
const saveLeague = (l: League) => store.set(leagueKey(l.code), JSON.stringify(l));

export async function getMembers(code: string): Promise<Record<string, Member>> {
  const all = await store.hgetall(membersKey(code));
  return Object.fromEntries(
    Object.entries(all).map(([k, v]) => {
      const m = JSON.parse(v) as Partial<Member>;
      return [k, { name: m.name ?? "Player", joinedAt: m.joinedAt ?? 0, playing: m.playing ?? true, pin: m.pin ?? "", key: m.key ?? "" }];
    })
  );
}
/** Only the members taking part in matches. */
export const playersOf = (members: Record<string, Member>) =>
  Object.fromEntries(Object.entries(members).filter(([, m]) => m.playing));

export async function getResults(code: string): Promise<Record<string, MatchResult>> {
  const all = await store.hgetall(resultsKey(code));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.parse(v) as MatchResult]));
}
const saveResult = (code: string, fid: string, uid: string, r: MatchResult) =>
  store.hset(resultsKey(code), mkey(fid, uid), JSON.stringify(r));

// ---------- identity: full name + PIN, remembered on the device by a cookie ----------

function cleanName(raw: string) {
  const name = raw.trim().replace(/\s+/g, " ").slice(0, 50);
  if (name.split(" ").length < 2) throw new Error("Please enter your full name (first and last name)");
  return name;
}

async function addMember(code: string, fullName: string, playing: boolean) {
  const name = cleanName(fullName);
  const members = await getMembers(code);
  if (Object.values(members).some((m) => m.name.toLowerCase() === name.toLowerCase()))
    throw new Error("Someone with that name is already in this league. If it’s you, sign back in with your PIN instead.");
  const uid = randomBytes(8).toString("hex");
  const member: Member = {
    name,
    joinedAt: Date.now(),
    playing,
    pin: String(Math.floor(1000 + Math.random() * 9000)),
    key: randomBytes(16).toString("hex"),
  };
  await store.hset(membersKey(code), uid, JSON.stringify(member));
  return { uid, member };
}

async function startSession(code: string, uid: string) {
  const token = randomBytes(24).toString("hex");
  await store.set(sessionKey(token), `${code}:${uid}`, YEAR);
  (await cookies()).set(cookieName(code), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: YEAR,
  });
}

/** The member signed in to this league on this device, if any. */
export async function currentMember(code: string) {
  const c = code.toUpperCase();
  const token = (await cookies()).get(cookieName(c))?.value;
  if (!token) return null;
  const v = await store.get(sessionKey(token));
  if (!v || !v.startsWith(c + ":")) return null;
  const uid = v.slice(c.length + 1);
  const members = await getMembers(c);
  return members[uid] ? { uid, ...members[uid] } : null;
}

export async function requireMember(code: string) {
  const m = await currentMember(code);
  if (!m) throw Object.assign(new Error("Sign in to this league first"), { status: 401 });
  return m;
}

export async function signIn(code: string, name: string, pin: string) {
  const l = await getLeague(code);
  if (!l) throw new Error("No league found with that code");
  const members = await getMembers(l.code);
  const entry = Object.entries(members).find(([, m]) => m.name.toLowerCase() === name.trim().toLowerCase());
  if (!entry) throw new Error("That name isn’t in this league");
  const [uid, m] = entry;
  const fails = Number((await store.get(failKey(l.code, uid))) || 0);
  if (fails >= 5) throw new Error("Too many wrong PINs. Try again in 15 minutes, or ask the organiser for your PIN.");
  if (m.pin !== pin.trim()) {
    await store.set(failKey(l.code, uid), String(fails + 1), 15 * 60);
    throw new Error("Wrong PIN");
  }
  await store.del(failKey(l.code, uid));
  await startSession(l.code, uid);
  return uid;
}

/** Personal sign-in link: /league/CODE/me/KEY */
export async function signInWithKey(code: string, key: string) {
  const l = await getLeague(code);
  if (!l) throw new Error("No league found with that code");
  const members = await getMembers(l.code);
  const entry = Object.entries(members).find(([, m]) => m.key && m.key === key);
  if (!entry) throw new Error("This sign-in link isn’t valid");
  await startSession(l.code, entry[0]);
  return entry[0];
}

export async function signOut(code: string) {
  const jar = await cookies();
  const c = code.toUpperCase();
  const t = jar.get(cookieName(c))?.value;
  if (t) await store.del(sessionKey(t));
  jar.delete(cookieName(c));
}

// ---------- league lifecycle ----------

export async function createLeague(opts: {
  fullName: string;
  name: string;
  schedule: Schedule;
  timeLimit: number;
  vowels: number | null;
  play: boolean;
  deadlineDays: number | null;
}) {
  cleanName(opts.fullName);
  const name = opts.name.trim().slice(0, 40) || `${opts.fullName.trim().split(" ")[0]}'s league`;
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let i = 0; i < 20; i++) {
    const code = Array.from({ length: 6 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
    const league: League = {
      code,
      name,
      ownerId: "",
      schedule: opts.schedule === "daily" ? "daily" : "live",
      timeLimit: Math.min(MAX_TIME_SEC, Math.max(30, Math.floor(opts.timeLimit))),
      vowels: opts.vowels,
      status: "open",
      fixtures: [],
      matchdays: 0,
      startDate: null,
      deadlineDays:
        opts.schedule === "daily" && opts.deadlineDays !== null ? Math.min(6, Math.max(0, Math.floor(opts.deadlineDays))) : null,
      createdAt: Date.now(),
    };
    if (!(await store.setNX(leagueKey(code), JSON.stringify(league), YEAR))) continue;
    const { uid, member } = await addMember(code, opts.fullName, opts.play);
    league.ownerId = uid;
    await saveLeague(league); // also drops the setNX expiry
    await startSession(code, uid);
    return { league, uid, member };
  }
  throw new Error("Could not create a league code, try again");
}

export async function joinLeague(code: string, fullName: string) {
  const l = await getLeague(code);
  if (!l) throw new Error("No league found with that code");
  if (l.status !== "open") throw new Error("This league has already started, so new players can’t join");
  const members = await getMembers(l.code);
  if (Object.values(members).filter((m) => m.playing).length >= 20) throw new Error("This league is full (20 players max)");
  const { uid, member } = await addMember(l.code, fullName, true);
  await startSession(l.code, uid);
  return { uid, member };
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

async function ownerLeague(code: string, uid: string, what: string) {
  const l = await getLeague(code);
  if (!l) throw new Error("League not found");
  if (l.ownerId !== uid) throw new Error(`Only the organiser can ${what}`);
  return l;
}

export async function startLeague(code: string, uid: string) {
  const l = await ownerLeague(code, uid, "start the league");
  if (l.status !== "open") throw new Error("The league has already started");
  const players = Object.keys(playersOf(await getMembers(l.code)));
  if (players.length < MIN_PLAYERS) throw new Error(`You need at least ${MIN_PLAYERS} players to start`);
  const pool = pickWords(players.length * (players.length - 1), l.vowels);
  let i = 0;
  const { fixtures, matchdays } = makeFixtures(players, () => pool[i++]);
  l.fixtures = fixtures;
  l.matchdays = matchdays;
  l.status = "active";
  l.startDate = londonDate();
  await saveLeague(l);
  later(`league:${l.code}:started`, () => announceStart(l));
  return l;
}

export async function endLeague(code: string, uid: string) {
  const l = await ownerLeague(code, uid, "end the league");
  if (l.status !== "active") throw new Error("Only a running league can be ended");
  l.status = "finished";
  l.endedEarly = true;
  await saveLeague(l);
  later(`league:${l.code}:ended:${Date.now()}`, () => announceFinish(l, true));
  return l;
}

/** Undo "End league": everything played so far is kept and unplayed matches can be played again. */
export async function reopenLeague(code: string, uid: string) {
  const l = await ownerLeague(code, uid, "reopen the league");
  if (l.status !== "finished" || !l.fixtures.length) throw new Error("This league isn’t ended");
  const results = await getResults(l.code);
  if (l.fixtures.every((f) => matchState(f, results).complete)) throw new Error("Every match has been played, so there’s nothing to reopen");
  l.status = "active";
  l.endedEarly = false;
  await saveLeague(l);
  later(`league:${l.code}:reopened:${Date.now()}`, () =>
    notify({ kind: "league", id: l.code }, "all", {
      title: `▶️ ${l.name} is back on`,
      body: "The organiser reopened the league. Your unplayed matches are open again.",
      url: `/league/${l.code}`,
      tag: `league-${l.code}`,
    })
  );
  return l;
}

export async function removePlayer(code: string, uid: string, target: string) {
  const l = await ownerLeague(code, uid, "remove players");
  if (l.status !== "open") throw new Error("Players can’t be removed after the league starts");
  if (target === l.ownerId) throw new Error("The organiser can’t be removed");
  await store.hdel(membersKey(l.code), target);
}

// ---------- matches & table ----------

export interface MatchState {
  homeDone: boolean;
  awayDone: boolean;
  complete: boolean;
  homePts: number;
  awayPts: number;
  homeForfeit: boolean;
  awayForfeit: boolean;
  /** who won: forfeits lose regardless of score; two forfeits are a loss for both */
  outcome: "home" | "away" | "draw" | "bothLose" | null;
}
export function matchState(f: Fixture, results: Record<string, MatchResult>): MatchState {
  const h = results[mkey(f.id, f.home)];
  const a = results[mkey(f.id, f.away)];
  const complete = !!h?.done && !!a?.done;
  const hf = !!h?.forfeit;
  const af = !!a?.forfeit;
  let outcome: MatchState["outcome"] = null;
  if (complete) {
    if (hf && af) outcome = "bothLose";
    else if (hf) outcome = "away";
    else if (af) outcome = "home";
    else outcome = h!.points > a!.points ? "home" : h!.points < a!.points ? "away" : "draw";
  }
  return { homeDone: !!h?.done, awayDone: !!a?.done, complete, homePts: h?.points ?? 0, awayPts: a?.points ?? 0, homeForfeit: hf, awayForfeit: af, outcome };
}

export async function loadLeague(code: string) {
  const l = await getLeague(code);
  if (!l) return null;
  const [members, results] = await Promise.all([getMembers(l.code), getResults(l.code)]);
  const now = Date.now();
  // time limits
  for (const [k, r] of Object.entries(results)) {
    if (!r.done && r.startedAt && now >= r.startedAt + l.timeLimit * 1000) {
      r.done = true;
      r.doneAt = r.startedAt + l.timeLimit * 1000;
      const [fid, uid] = k.split(":");
      await saveResult(l.code, fid, uid, r);
    }
  }
  // forfeit anyone who missed a deadline (players mid-match get to finish within their time limit)
  const forfeited = new Set<string>();
  if (l.status === "active" && hasDeadline(l)) {
    for (const f of l.fixtures) {
      if (!deadlinePassed(l, f)) continue;
      for (const uid of [f.home, f.away]) {
        if (results[mkey(f.id, uid)]) continue;
        const r: MatchResult = { guesses: [], splits: [], solved: false, done: true, timeMs: null, startedAt: 0, breakdown: { ...ZERO }, points: 0, forfeit: true };
        results[mkey(f.id, uid)] = r;
        await saveResult(l.code, f.id, uid, r);
        forfeited.add(f.id);
      }
    }
  }
  for (const fid of forfeited) {
    const f = l.fixtures.find((x) => x.id === fid)!;
    const snapshot = { ...results };
    later(`league:${l.code}:result:${fid}`, () => announceResult(l, f, snapshot, members));
  }
  if (l.status === "active" && l.fixtures.length && l.fixtures.every((f) => matchState(f, results).complete)) {
    l.status = "finished";
    await saveLeague(l);
    const snapshot = { ...results };
    later(`league:${l.code}:finished`, () => announceFinish(l, false, snapshot, members));
  }
  return { league: l, members, players: playersOf(members), results };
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

export function table(l: League, players: Record<string, Member>, results: Record<string, MatchResult>): TableRow[] {
  const rows: Record<string, TableRow> = {};
  for (const [uid, p] of Object.entries(players))
    rows[uid] = { uid, name: p.name, P: 0, W: 0, D: 0, L: 0, GF: 0, GA: 0, GD: 0, Pts: 0, solved: 0, solvePts: 0, speedPts: 0, attemptPts: 0, timeMs: 0, form: [] };
  for (const f of [...l.fixtures].sort((a, b) => a.md - b.md)) {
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
      const won = s.outcome === (uid === f.home ? "home" : "away");
      row.P++;
      row.GF += gf;
      row.GA += ga;
      if (won) {
        row.W++;
        row.Pts += WIN;
        row.form.push("W");
      } else if (s.outcome === "draw") {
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

export async function beginMatch(code: string, fid: string, uid: string) {
  const data = await loadLeague(code);
  if (!data) throw new Error("League not found");
  const f = fixtureFor(data.league, fid, uid);
  const existing = data.results[mkey(f.id, uid)];
  if (existing?.forfeit) throw new Error("The deadline for this match has passed. It counts as a loss.");
  if (!existing) {
    const r: MatchResult = { guesses: [], splits: [], solved: false, done: false, timeMs: null, startedAt: Date.now(), breakdown: { ...ZERO }, points: 0 };
    await saveResult(data.league.code, f.id, uid, r);
  }
}

export async function guessMatch(code: string, fid: string, uid: string, guessRaw: string) {
  const data = await loadLeague(code);
  if (!data) throw new Error("League not found");
  const l = data.league;
  const f = fixtureFor(l, fid, uid);
  const r = data.results[mkey(f.id, uid)];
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
  if (r.done) r.doneAt = Date.now();
  await saveResult(l.code, f.id, uid, r);
  if (r.done) {
    const results = { ...data.results, [mkey(f.id, uid)]: r };
    const oppId = f.home === uid ? f.away : f.home;
    if (results[mkey(f.id, oppId)]?.done) {
      later(`league:${l.code}:result:${f.id}`, () => announceResult(l, f, results, data.members));
    } else {
      later(`league:${l.code}:yourturn:${f.id}`, () =>
        notify({ kind: "league", id: l.code }, [oppId], {
          title: `🎯 ${data.members[uid]?.name ?? "Your opponent"} has played`,
          body: `They scored ${r.points} points in your matchday ${f.md} match. Your turn to beat it!`,
          url: `/league/${l.code}/match/${f.id}`,
          tag: `match-${l.code}-${f.id}`,
        })
      );
    }
  }
  return { invalid: false as const };
}

export function sideView(f: Fixture, r: MatchResult | undefined, show: boolean) {
  return {
    started: !!r,
    done: !!r?.done,
    startedAt: r?.startedAt ?? 0,
    // Points are public as soon as a player finishes; only the letters (and the word) stay hidden
    // until both players have finished, so nobody gets clues.
    solved: r?.done ? !!r.solved : false,
    timeMs: r?.done ? r.timeMs ?? null : null,
    points: r?.done ? r.points : 0,
    breakdown: r?.done ? r.breakdown : null,
    forfeit: !!r?.forfeit,
    lettersHidden: !!r?.done && !show,
    splits: show ? r?.splits ?? [] : [],
    guesses: show ? r?.guesses ?? [] : [],
    tiles: (show ? r?.guesses ?? [] : []).map((g) => evaluate(g, f.word)) as Tile[][],
  };
}

export { mkey };

// ---------- notifications ----------

/** Runs after the response is sent, once per key. */
function later(key: string, fn: () => Promise<unknown>) {
  try {
    after(() => once(key, fn));
  } catch {
    void once(key, fn); // outside a request (tests)
  }
}

const first = (n: string) => n.split(" ")[0];

async function announceStart(l: League) {
  const members = await getMembers(l.code);
  const notes: Record<string, Note> = {};
  for (const [uid, m] of Object.entries(members)) {
    const mine = l.fixtures.filter((f) => f.home === uid || f.away === uid).sort((a, b) => a.md - b.md);
    if (!mine.length) continue;
    const f = mine[0];
    const opp = members[f.home === uid ? f.away : f.home]?.name ?? "your opponent";
    notes[uid] = {
      title: `⚔️ ${l.name} has kicked off!`,
      body:
        l.schedule === "live"
          ? `All ${mine.length} of your matches are open. First up: you v ${opp}.`
          : `Matchday 1 is open: you v ${opp}. One match a day from now on.`,
      url: `/league/${l.code}`,
      tag: `league-${l.code}`,
    };
  }
  await notifyEach({ kind: "league", id: l.code }, notes);
}

async function announceResult(l: League, f: Fixture, results: Record<string, MatchResult>, members: Record<string, Member>) {
  const s = matchState(f, results);
  if (!s.complete) return;
  const url = `/league/${l.code}/match/${f.id}`;
  const tag = `match-${l.code}-${f.id}`;
  const notes: Record<string, Note> = {};
  for (const side of ["home", "away"] as const) {
    const uid = f[side];
    const other = side === "home" ? "away" : "home";
    const opp = first(members[f[other]]?.name ?? "your opponent");
    const mine = side === "home" ? s.homePts : s.awayPts;
    const theirs = side === "home" ? s.awayPts : s.homePts;
    const myFF = side === "home" ? s.homeForfeit : s.awayForfeit;
    const theirFF = side === "home" ? s.awayForfeit : s.homeForfeit;
    let title: string;
    let body: string;
    if (myFF && theirFF) {
      title = `⏰ Matchday ${f.md} v ${opp}: both missed`;
      body = "Neither of you played before the deadline, so it’s a loss for both.";
    } else if (myFF) {
      title = `⏰ You missed matchday ${f.md}`;
      body = `The deadline passed, so your match v ${opp} counts as a loss.`;
    } else if (theirFF) {
      title = `🏆 You win matchday ${f.md}! +3`;
      body = `${opp} missed the deadline, so the match is yours.`;
    } else if (s.outcome === side) {
      title = `🏆 You beat ${opp}! +3`;
      body = `Matchday ${f.md}: ${mine}–${theirs}. Tap to compare guesses.`;
    } else if (s.outcome === "draw") {
      title = `🤝 Draw with ${opp}. +1`;
      body = `Matchday ${f.md}: ${mine}–${theirs}. Tap to compare guesses.`;
    } else {
      title = `${opp} won matchday ${f.md}`;
      body = `${theirs}–${mine}. Tap to see how they did it.`;
    }
    notes[uid] = { title, body, url, tag };
  }
  await notifyEach({ kind: "league", id: l.code }, notes);
}

async function announceFinish(l: League, early: boolean, results?: Record<string, MatchResult>, members?: Record<string, Member>) {
  const m = members ?? (await getMembers(l.code));
  const r = results ?? (await getResults(l.code));
  const rows = table(l, playersOf(m), r);
  const champ = rows[0];
  const notes: Record<string, Note> = {};
  for (const uid of Object.keys(m)) {
    const pos = rows.findIndex((x) => x.uid === uid) + 1;
    notes[uid] = {
      title: early ? `🏁 ${l.name} has been ended` : `🏆 ${l.name} is over: ${champ?.name ?? "?"} is champion!`,
      body: pos ? `You finished #${pos} of ${rows.length} with ${rows[pos - 1].Pts} points. Tap for the final table.` : "Tap for the final table.",
      url: `/league/${l.code}`,
      tag: `league-${l.code}`,
    };
  }
  await notifyEach({ kind: "league", id: l.code }, notes);
}

/** Morning job for daily leagues: tells each player about today's match and any last-day deadlines. */
export async function sendDailyNotifications() {
  const codes = await activeLeagueCodes();
  const today = londonDate();
  let leagues = 0;
  for (const code of codes) {
    const data = await loadLeague(code);
    if (!data || data.league.status !== "active" || data.league.schedule !== "daily") continue;
    const { league: l, members, results } = data;
    await once(`league:${l.code}:daily:${today}`, async () => {
      leagues++;
      const notes: Record<string, Note> = {};
      for (const uid of Object.keys(playersOf(members))) {
        const open = l.fixtures
          .filter((f) => (f.home === uid || f.away === uid) && unlocked(l, f) && !results[mkey(f.id, uid)])
          .sort((a, b) => a.md - b.md);
        if (!open.length) continue;
        const todayFx = open.find((f) => f.md - 1 === dayIndex(l));
        const lastDay = open.filter((f) => deadlineDate(l, f) === today);
        const f = todayFx ?? open[0];
        const opp = first(members[f.home === uid ? f.away : f.home]?.name ?? "your opponent");
        notes[uid] = {
          title: lastDay.length ? `⏰ Last day to play ${lastDay.length > 1 ? `${lastDay.length} matches` : "your match"}!` : `📅 Matchday ${f.md} is open`,
          body:
            (todayFx ? `Today: you v ${opp}.` : `You v ${opp} is waiting.`) +
            (open.length > 1 ? ` You have ${open.length} matches to play.` : "") +
            (lastDay.length ? " Play today or it counts as a loss." : ""),
          url: `/league/${l.code}/match/${f.id}`,
          tag: `league-${l.code}`,
        };
      }
      await notifyEach({ kind: "league", id: l.code }, notes);
    });
  }
  return { leagues };
}

// ---------- "your opponent is waiting" reminders ----------

export const REMIND_EVERY_MS = 6 * 60 * 60 * 1000;

/** Every running league, found by scanning the database (so leagues started before this feature are included). */
async function activeLeagueCodes() {
  const keys = await store.scan("league:*");
  const codes = keys.filter((k) => /^league:[A-Z0-9]{6}$/.test(k)).map((k) => k.slice(7));
  const out: string[] = [];
  for (const c of codes) {
    const l = await getLeague(c);
    if (l?.status === "active") out.push(c);
  }
  return out;
}

const finishedAt = (r: MatchResult, l: League) => r.doneAt ?? (r.startedAt ? r.startedAt + (r.splits.at(-1) ?? l.timeLimit * 1000) : 0);

/**
 * When one player has played a match and the other hasn't, remind the other player every 6 hours
 * (6h, 12h, 18h ... after their opponent finished) until they play, the deadline passes or the league ends.
 */
export async function sendTurnReminders(l: League, members: Record<string, Member>, results: Record<string, MatchResult>) {
  if (l.status !== "active") return 0;
  const now = Date.now();
  let due = 0;
  for (const f of l.fixtures) {
    if (!unlocked(l, f) || deadlinePassed(l, f)) continue;
    for (const [played, waiting] of [
      [f.home, f.away],
      [f.away, f.home],
    ] as const) {
      const a = results[mkey(f.id, played)];
      if (!a?.done || a.forfeit || results[mkey(f.id, waiting)]) continue; // nothing to remind, or they've started
      const at = finishedAt(a, l);
      if (!at) continue;
      const k = Math.floor((now - at) / REMIND_EVERY_MS);
      if (k < 1) continue; // the instant "your turn" notification covers the first 6 hours
      due++;
      const hours = Math.round((now - at) / 3600000);
      const who = members[played]?.name ?? "Your opponent";
      const dl = deadlineDate(l, f);
      await once(`league:${l.code}:remind:${f.id}:${waiting}:${k}`, () =>
        notify({ kind: "league", id: l.code }, [waiting], {
          title: `⏰ ${first(who)} is waiting for you`,
          body:
            `${who} played your matchday ${f.md} match ${hours} hour${hours === 1 ? "" : "s"} ago and scored ${a.points}. Tap to play.` +
            (dl === londonDate() ? " Today is the last day!" : ""),
          url: `/league/${l.code}/match/${f.id}`,
          tag: `match-${l.code}-${f.id}`,
        })
      );
    }
  }
  return due;
}

/** Scheduled job: reminders across every running league. */
export async function sendAllTurnReminders() {
  let leagues = 0;
  let due = 0;
  for (const code of await activeLeagueCodes()) {
    const data = await loadLeague(code);
    if (!data || data.league.status !== "active") continue;
    leagues++;
    due += await sendTurnReminders(data.league, data.members, data.results);
  }
  return { leagues, due };
}

/** Cheap check when anyone opens the league, so reminders go out even between scheduled runs (at most every 10 minutes). */
export function remindSoon(l: League, members: Record<string, Member>, results: Record<string, MatchResult>) {
  if (l.status !== "active") return;
  const run = async () => {
    if (await store.setNX(`remindcheck:${l.code}`, "1", 600)) await sendTurnReminders(l, members, results);
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
