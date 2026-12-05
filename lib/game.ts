import { store } from "./store";
import { evaluate, isValidWord, pickWords, Tile } from "./words";

export const MAX_ATTEMPTS = 6;
export const MAX_TIME_SEC = 600; // 10 minutes per round, max
const TTL = 60 * 60 * 12; // rooms live 12 hours

export type Status = "lobby" | "playing" | "reveal" | "finished";

export interface Room {
  pin: string;
  hostName: string;
  hostKey: string;
  rounds: number;
  timeLimit: number; // seconds
  vowels: number | null;
  words: string[];
  status: Status;
  round: number; // 0-based
  startedAt: number;
  createdAt: number;
}

export interface Player {
  name: string;
  joinedAt: number;
}

export interface Result {
  guesses: string[];
  solved: boolean;
  done: boolean;
  timeMs: number | null;
  splits: number[]; // ms since round start for each guess
  points: number;
}

const roomKey = (pin: string) => `room:${pin}`;
const playersKey = (pin: string) => `room:${pin}:players`;
const resultsKey = (pin: string) => `room:${pin}:results`;

const rid = (n = 16) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function createRoom(opts: { hostName: string; rounds: number; timeLimit: number; vowels: number | null }) {
  const rounds = Math.min(20, Math.max(1, Math.floor(opts.rounds)));
  const timeLimit = Math.min(MAX_TIME_SEC, Math.max(30, Math.floor(opts.timeLimit)));
  for (let tries = 0; tries < 20; tries++) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const room: Room = {
      pin,
      hostName: opts.hostName.slice(0, 24) || "Host",
      hostKey: rid(),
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
  return raw ? (JSON.parse(raw) as Room) : null;
}
const saveRoom = (room: Room) => store.set(roomKey(room.pin), JSON.stringify(room), TTL);

export async function getPlayers(pin: string): Promise<Record<string, Player>> {
  const all = await store.hgetall(playersKey(pin));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.parse(v) as Player]));
}

export async function getResults(pin: string): Promise<Record<string, Result>> {
  const all = await store.hgetall(resultsKey(pin));
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, JSON.parse(v) as Result]));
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

export function pointsFor(r: Result, limitMs: number) {
  if (!r.solved || r.timeMs === null) return 0;
  const speed = Math.round(1000 * (1 - r.timeMs / (limitMs * 2))); // 500–1000
  const fewer = (MAX_ATTEMPTS - r.guesses.length) * 100; // 0–500
  return Math.max(0, speed + fewer);
}

/** Moves a playing round to "reveal" when time is up or everyone is done. */
export async function maybeEndRound(room: Room, players?: Record<string, Player>, results?: Record<string, Result>) {
  if (room.status !== "playing") return room;
  const timeUp = Date.now() >= room.startedAt + room.timeLimit * 1000;
  let allDone = false;
  if (!timeUp) {
    players ??= await getPlayers(room.pin);
    results ??= await getResults(room.pin);
    const ids = Object.keys(players);
    allDone = ids.length > 0 && ids.every((id) => results![`${room.round}:${id}`]?.done);
  }
  if (timeUp || allDone) {
    room.status = room.round + 1 >= room.rounds ? "finished" : "reveal";
    await saveRoom(room);
  }
  return room;
}

export async function hostAction(pin: string, hostKey: string, action: "start" | "next" | "endRound") {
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
  } else if (action === "endRound" && room.status === "playing") {
    room.status = room.round + 1 >= room.rounds ? "finished" : "reveal";
  } else return room;
  await saveRoom(room);
  return room;
}

export async function submitGuess(pin: string, pid: string, guessRaw: string) {
  let room = await getRoom(pin);
  if (!room) throw new Error("Game not found");
  room = await maybeEndRound(room);
  if (room.status !== "playing") throw new Error("This round is over");
  const player = await store.hget(playersKey(pin), pid);
  if (!player) throw new Error("You are not in this game");

  const guess = guessRaw.toLowerCase().trim();
  if (!isValidWord(guess)) return { invalid: true as const };

  const field = `${room.round}:${pid}`;
  const raw = await store.hget(resultsKey(pin), field);
  const r: Result = raw
    ? JSON.parse(raw)
    : { guesses: [], solved: false, done: false, timeMs: null, splits: [], points: 0 };
  if (r.done) throw new Error("You've already finished this round");

  const answer = room.words[room.round];
  const elapsed = Date.now() - room.startedAt;
  r.guesses.push(guess);
  r.splits.push(elapsed);
  if (guess === answer) {
    r.solved = true;
    r.done = true;
    r.timeMs = elapsed;
  } else if (r.guesses.length >= MAX_ATTEMPTS) {
    r.done = true;
  }
  r.points = pointsFor(r, room.timeLimit * 1000);
  await store.hset(resultsKey(pin), field, JSON.stringify(r), TTL);
  await maybeEndRound(room);
  return { invalid: false as const, result: r };
}

export interface LeaderRow {
  pid: string;
  name: string;
  points: number;
  solved: number;
  attempts: number;
  timeMs: number;
  roundPoints?: number;
}

/** Totals across all rounds that have been revealed. */
export function leaderboard(room: Room, players: Record<string, Player>, results: Record<string, Result>): LeaderRow[] {
  const lastCounted = room.status === "playing" || room.status === "lobby" ? room.round - 1 : room.round;
  const rows = Object.entries(players).map(([pid, p]) => {
    const row: LeaderRow = { pid, name: p.name, points: 0, solved: 0, attempts: 0, timeMs: 0 };
    for (let i = 0; i <= lastCounted; i++) {
      const r = results[`${i}:${pid}`];
      if (!r) continue;
      row.points += r.points;
      row.attempts += r.guesses.length;
      if (r.solved) {
        row.solved += 1;
        row.timeMs += r.timeMs ?? 0;
      }
      if (i === room.round) row.roundPoints = r.points;
    }
    return row;
  });
  return rows.sort((a, b) => b.points - a.points || b.solved - a.solved || a.timeMs - b.timeMs);
}

export function colorize(guesses: string[], answer: string): Tile[][] {
  return guesses.map((g) => evaluate(g, answer));
}
