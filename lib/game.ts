import { store } from "./store";
import { evaluate, isValidWord, pickWords, Tile } from "./words";
import { Breakdown, scoreWord, ZERO } from "./scoring";
import { after } from "next/server";
import { notify, notifyEach, once } from "./push";

export const MAX_ATTEMPTS = 6;
export const MAX_TIME_SEC = 600; // 10 minutes per word, max
const TTL = 60 * 60 * 24; // rooms live 24 hours

export type Status = "lobby" | "playing" | "reveal" | "finished";
/** together = everyone plays the same word at the same time; pace = each player moves on when they finish */
export type Mode = "together" | "pace";

export interface Room {
  pin: string;
  hostName: string;
  hostKey: string;
  mode: Mode;
  rounds: number;
  timeLimit: number; // seconds per word
  vowels: number | null;
  words: string[];
  status: Status;
  round: number; // together mode: current round (0-based)
  startedAt: number; // together mode: when the current round started
  createdAt: number;
}

export interface Player {
  name: string;
  joinedAt: number;
}

export interface Result {
  guesses: string[];
  splits: number[]; // ms since this word started, per guess
  solved: boolean;
  done: boolean;
  timeMs: number | null;
  startedAt: number;
  breakdown: Breakdown;
  points: number;
}

const roomKey = (pin: string) => `room:${pin}`;
const playersKey = (pin: string) => `room:${pin}:players`;
const resultsKey = (pin: string) => `room:${pin}:results`;
const rkey = (round: number, pid: string) => `${round}:${pid}`;

export const rid = (n = 16) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function createRoom(opts: {
  hostName: string;
  rounds: number;
  timeLimit: number;
  vowels: number | null;
  mode: Mode;
}) {
  const rounds = Math.min(20, Math.max(1, Math.floor(opts.rounds)));
  const timeLimit = Math.min(MAX_TIME_SEC, Math.max(30, Math.floor(opts.timeLimit)));
  for (let tries = 0; tries < 20; tries++) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const room: Room = {
      pin,
      hostName: opts.hostName.slice(0, 24) || "Host",
      hostKey: rid(),
      mode: opts.mode === "pace" ? "pace" : "together",
      rounds,
      timeLimit,
      vowels: opts.vowels,
      words: pickWords(rounds, opts.vowels),
      status: "lobby",
      round: 0,
      startedAt: 0,
      createdAt: Date.now(),
    };
    if (await store.setNX(roomKey(pin), JSON.stringify(room), TTL)) return room;
  }
  throw new Error("Could not allocate a PIN, try again");
}

export async function getRoom(pin: string): Promise<Room | null> {
  const raw = await store.get(roomKey(pin));
  if (!raw) return null;
  const room = JSON.parse(raw) as Room;
  room.mode ??= "together";
  return room;
}
const saveRoom = (room: Room) => store.set(roomKey(room.pin), JSON.stringify(room), TTL);

export async function getPlayers(pin: string): Promise<Record<string, Player>> {
  const all = await store.hgetall(playersKey(pin));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.parse(v) as Player]));
}

export async function getResults(pin: string): Promise<Record<string, Result>> {
  const all = await store.hgetall(resultsKey(pin));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, normalizeResult(JSON.parse(v))]));
}
const saveResult = (pin: string, round: number, pid: string, r: Result) =>
  store.hset(resultsKey(pin), rkey(round, pid), JSON.stringify(r), TTL);

function normalizeResult(r: Partial<Result>): Result {
  return {
    guesses: r.guesses ?? [],
    splits: r.splits ?? [],
    solved: !!r.solved,
    done: !!r.done,
    timeMs: r.timeMs ?? null,
    startedAt: r.startedAt ?? 0,
    breakdown: r.breakdown ?? { ...ZERO },
    points: r.points ?? 0,
  };
}

export async function joinRoom(pin: string, name: string) {
  const room = await getRoom(pin);
  if (!room) throw new Error("No game found with that PIN");
  if (room.status === "finished") throw new Error("This game has already finished");
  const clean = name.trim().slice(0, 20);
  if (!clean) throw new Error("Please enter a name");
  const players = await getPlayers(pin);
  if (Object.values(players).some((p) => p.name.toLowerCase() === clean.toLowerCase()))
    throw new Error("That name is taken in this game — try another");
  if (Object.keys(players).length >= 200) throw new Error("This game is full");
  const pid = rid(8);
  await store.hset(playersKey(pin), pid, JSON.stringify({ name: clean, joinedAt: Date.now() }), TTL);
  return pid;
}

/** Own-pace mode: the first word this player hasn't finished. Equals room.rounds when they're all done. */
export function paceRound(room: Room, results: Record<string, Result>, pid: string) {
  for (let i = 0; i < room.rounds; i++) if (!results[rkey(i, pid)]?.done) return i;
  return room.rounds;
}

/**
 * Applies time limits and end-of-round / end-of-game rules.
 * Mutates `room` and `results` in place and persists any change.
 */
export async function settle(room: Room, players: Record<string, Player>, results: Record<string, Result>) {
  if (room.status !== "playing") return room;
  const now = Date.now();
  const ids = Object.keys(players);
  const limit = room.timeLimit * 1000;

  if (room.mode === "together") {
    const timeUp = now >= room.startedAt + limit;
    const allDone = ids.length > 0 && ids.every((id) => results[rkey(room.round, id)]?.done);
    if (timeUp || allDone) {
      room.status = room.round + 1 >= room.rounds ? "finished" : "reveal";
      await saveRoom(room);
      announce(room);
    }
    return room;
  }

  // pace mode: expire each player's word individually
  for (const id of ids) {
    const r = paceRound(room, results, id);
    const res = results[rkey(r, id)];
    if (res && !res.done && res.startedAt && now >= res.startedAt + limit) {
      res.done = true;
      await saveResult(room.pin, r, id, res);
    }
  }
  if (ids.length > 0 && ids.every((id) => paceRound(room, results, id) >= room.rounds)) {
    room.status = "finished";
    await saveRoom(room);
    announce(room);
  }
  return room;
}

export async function loadAll(pin: string) {
  const room = await getRoom(pin);
  if (!room) return null;
  const [players, results] = await Promise.all([getPlayers(pin), getResults(pin)]);
  await settle(room, players, results);
  return { room, players, results };
}

export async function hostAction(pin: string, hostKey: string, action: "start" | "next" | "endRound" | "endGame") {
  const room = await getRoom(pin);
  if (!room) throw new Error("Game not found");
  if (room.hostKey !== hostKey) throw new Error("Only the host can do that");
  if (action === "start" && room.status === "lobby") {
    room.status = "playing";
    room.round = 0;
    room.startedAt = Date.now();
  } else if (action === "next" && room.status === "reveal") {
    room.round += 1;
    room.status = "playing";
    room.startedAt = Date.now();
  } else if (action === "endRound" && room.status === "playing" && room.mode === "together") {
    room.status = room.round + 1 >= room.rounds ? "finished" : "reveal";
  } else if (action === "endGame" && room.status !== "finished") {
    room.status = "finished";
  } else return room;
  await saveRoom(room);
  announce(room);
  return room;
}

/**
 * Push notifications for game events. Runs after the response is sent, and only once per event,
 * even if two requests notice the same change.
 */
function announce(room: Room) {
  const scope = { kind: "room" as const, id: room.pin };
  const url = `/room/${room.pin}`;
  const tag = `room-${room.pin}`;
  const r = room.round + 1;
  const run = async () => {
    if (room.status === "playing" && room.round === 0) {
      await notify(scope, "all", {
        title: "🎮 The game has started!",
        body: room.mode === "pace" ? `${room.rounds} words, at your own pace. Tap to start your first word.` : `Round 1 of ${room.rounds} is live. Go!`,
        url,
        tag,
      });
    } else if (room.status === "playing") {
      await notify(scope, "all", { title: `▶️ Round ${r} of ${room.rounds} has started`, body: "Tap to play. The clock is running!", url, tag });
    } else if (room.status === "reveal" || room.status === "finished") {
      const [players, results] = await Promise.all([getPlayers(room.pin), getResults(room.pin)]);
      const board = leaderboard(players, results);
      const notes: Record<string, { title: string; body: string; url: string; tag: string }> = {};
      board.forEach((row, i) => {
        notes[row.pid] =
          room.status === "finished"
            ? {
                title: board[0]?.points ? `🏆 ${board[0].name} wins!` : "🏁 Game over",
                body: `You finished #${i + 1} of ${board.length} with ${row.points} points. Tap for the final leaderboard.`,
                url,
                tag,
              }
            : {
                title: `⏱ Round ${r} is over`,
                body: `The word was ${room.words[room.round].toUpperCase()}. You’re #${i + 1} of ${board.length} with ${row.points} points.`,
                url,
                tag,
              };
      });
      await notifyEach(scope, notes);
    }
  };
  const key = `room:${room.pin}:${room.status}:${room.round}`;
  try {
    after(() => once(key, run));
  } catch {
    void once(key, run); // outside a request (tests)
  }
}

/** Own-pace mode: start the clock on this player's next word. */
export async function beginWord(pin: string, pid: string) {
  const data = await loadAll(pin);
  if (!data) throw new Error("Game not found");
  const { room, players, results } = data;
  if (!players[pid]) throw new Error("You are not in this game");
  if (room.mode !== "pace" || room.status !== "playing") throw new Error("Not available right now");
  const r = paceRound(room, results, pid);
  if (r >= room.rounds) throw new Error("You've finished every word");
  if (!results[rkey(r, pid)]) {
    const fresh = normalizeResult({ startedAt: Date.now() });
    await saveResult(pin, r, pid, fresh);
  }
  return r;
}

export async function submitGuess(pin: string, pid: string, guessRaw: string) {
  const data = await loadAll(pin);
  if (!data) throw new Error("Game not found");
  const { room, players, results } = data;
  if (!players[pid]) throw new Error("You are not in this game");
  if (room.status !== "playing") throw new Error("This round is over");

  const guess = guessRaw.toLowerCase().trim();
  if (!isValidWord(guess)) return { invalid: true as const };

  let round: number;
  let r: Result;
  if (room.mode === "pace") {
    round = paceRound(room, results, pid);
    if (round >= room.rounds) throw new Error("You've finished every word");
    const existing = results[rkey(round, pid)];
    if (!existing) throw new Error("Start the word first");
    r = existing;
  } else {
    round = room.round;
    r = results[rkey(round, pid)] ?? normalizeResult({ startedAt: room.startedAt });
    r.startedAt = room.startedAt;
  }
  if (r.done) throw new Error("You've already finished this word");

  const answer = room.words[round];
  const elapsed = Date.now() - r.startedAt;
  r.guesses.push(guess);
  r.splits.push(elapsed);
  if (guess === answer) {
    r.solved = true;
    r.done = true;
    r.timeMs = elapsed;
  } else if (r.guesses.length >= MAX_ATTEMPTS) {
    r.done = true;
  }
  r.breakdown = scoreWord(r.solved, r.guesses.length, r.timeMs, room.timeLimit * 1000);
  r.points = r.breakdown.total;
  await saveResult(pin, round, pid, r);
  results[rkey(round, pid)] = r;
  await settle(room, players, results);
  return {
    invalid: false as const,
    round,
    result: r,
    tiles: r.guesses.map((g) => evaluate(g, answer)),
    word: r.done ? answer : null,
  };
}

export interface LeaderRow {
  pid: string;
  name: string;
  points: number;
  played: number;
  solved: number;
  attempts: number;
  timeMs: number; // total time on solved words
  solvePts: number;
  speedPts: number;
  attemptPts: number;
}

/** Totals over every finished word. */
export function leaderboard(players: Record<string, Player>, results: Record<string, Result>): LeaderRow[] {
  const rows: Record<string, LeaderRow> = {};
  for (const [pid, p] of Object.entries(players))
    rows[pid] = { pid, name: p.name, points: 0, played: 0, solved: 0, attempts: 0, timeMs: 0, solvePts: 0, speedPts: 0, attemptPts: 0 };
  for (const [key, r] of Object.entries(results)) {
    const pid = key.split(":")[1];
    const row = rows[pid];
    if (!row || !r.done) continue;
    row.played++;
    row.points += r.points;
    row.attempts += r.guesses.length;
    row.solvePts += r.breakdown.solve;
    row.speedPts += r.breakdown.speed;
    row.attemptPts += r.breakdown.attempts;
    if (r.solved) {
      row.solved++;
      row.timeMs += r.timeMs ?? 0;
    }
  }
  return Object.values(rows).sort(
    (a, b) => b.points - a.points || b.solved - a.solved || a.timeMs - b.timeMs || a.name.localeCompare(b.name)
  );
}

/** Whether `viewer` may see the letters a player typed in `round` (prevents spoilers). */
export function canSee(room: Room, results: Record<string, Result>, round: number, viewer: { pid?: string; isHost: boolean }) {
  if (room.status === "finished" || viewer.isHost) return true;
  if (room.mode === "together") return round < room.round || (round === room.round && room.status === "reveal");
  return !!viewer.pid && !!results[rkey(round, viewer.pid)]?.done;
}

export function history(
  room: Room,
  results: Record<string, Result>,
  target: string,
  viewer: { pid?: string; isHost: boolean }
) {
  const out: {
    round: number;
    word: string | null;
    guesses: string[];
    tiles: Tile[][];
    solved: boolean;
    timeMs: number | null;
    breakdown: Breakdown;
    hidden: boolean;
  }[] = [];
  for (let i = 0; i < room.rounds; i++) {
    const r = results[rkey(i, target)];
    if (!r || !r.done) continue;
    const visible = target === viewer.pid || canSee(room, results, i, viewer);
    out.push({
      round: i,
      word: visible ? room.words[i] : null,
      guesses: visible ? r.guesses : [],
      tiles: visible ? r.guesses.map((g) => evaluate(g, room.words[i])) : [],
      solved: r.solved,
      timeMs: r.timeMs,
      breakdown: r.breakdown,
      hidden: !visible,
    });
  }
  return out;
}

export { rkey };
