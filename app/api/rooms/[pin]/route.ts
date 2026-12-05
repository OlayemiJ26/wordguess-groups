import { NextRequest, NextResponse } from "next/server";
import {
  colorize,
  getPlayers,
  getResults,
  getRoom,
  hostAction,
  joinRoom,
  leaderboard,
  maybeEndRound,
  submitGuess,
} from "@/lib/game";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ pin: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { pin } = await ctx.params;
  const pid = req.nextUrl.searchParams.get("pid") || "";
  const hostKey = req.nextUrl.searchParams.get("hostKey") || "";
  let room = await getRoom(pin);
  if (!room) return NextResponse.json({ error: "No game found with that PIN" }, { status: 404 });
  const players = await getPlayers(pin);
  const results = await getResults(pin);
  room = await maybeEndRound(room, players, results);

  const isHost = hostKey === room.hostKey;
  const answer = room.words[room.round];
  const roundOver = room.status === "reveal" || room.status === "finished";
  const mine = pid ? results[`${room.round}:${pid}`] : undefined;

  const progress = Object.entries(players).map(([id, p]) => {
    const r = results[`${room!.round}:${id}`];
    return {
      pid: id,
      name: p.name,
      attempts: r?.guesses.length ?? 0,
      done: !!r?.done,
      solved: !!r?.solved,
      timeMs: r?.timeMs ?? null,
      points: r?.points ?? 0,
    };
  });

  return NextResponse.json({
    pin: room.pin,
    hostName: room.hostName,
    status: room.status,
    round: room.round,
    rounds: room.rounds,
    timeLimit: room.timeLimit,
    vowels: room.vowels,
    startedAt: room.startedAt,
    serverNow: Date.now(),
    isHost,
    me:
      pid && players[pid]
        ? {
            name: players[pid].name,
            guesses: mine?.guesses ?? [],
            tiles: mine ? colorize(mine.guesses, answer) : [],
            solved: !!mine?.solved,
            done: !!mine?.done,
            timeMs: mine?.timeMs ?? null,
            splits: mine?.splits ?? [],
            points: mine?.points ?? 0,
          }
        : null,
    // The word is only revealed once the round is over, or to a player who has finished it.
    word: roundOver || mine?.done ? answer : null,
    progress: progress.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)),
    leaderboard: leaderboard(room, players, results),
    playerCount: Object.keys(players).length,
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const { pin } = await ctx.params;
  try {
    const body = await req.json();
    switch (body.action) {
      case "join": {
        const pid = await joinRoom(pin, String(body.name || ""));
        return NextResponse.json({ pid });
      }
      case "guess": {
        const out = await submitGuess(pin, String(body.pid), String(body.guess || ""));
        if (out.invalid) return NextResponse.json({ invalid: true, error: "Not in word list" }, { status: 422 });
        return NextResponse.json({ ok: true });
      }
      case "start":
      case "next":
      case "endRound": {
        const room = await hostAction(pin, String(body.hostKey), body.action);
        return NextResponse.json({ status: room.status });
      }
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
