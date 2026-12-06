import { NextRequest, NextResponse } from "next/server";
import {
  beginWord,
  history,
  hostAction,
  joinRoom,
  leaderboard,
  loadAll,
  paceRound,
  rkey,
  submitGuess,
} from "@/lib/game";
import { evaluate } from "@/lib/words";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ pin: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { pin } = await ctx.params;
  const pid = req.nextUrl.searchParams.get("pid") || "";
  const hostKey = req.nextUrl.searchParams.get("hostKey") || "";
  const data = await loadAll(pin);
  if (!data) return NextResponse.json({ error: "No game found with that PIN" }, { status: 404 });
  const { room, players, results } = data;
  const isHost = !!hostKey && hostKey === room.hostKey;
  const pace = room.mode === "pace";
  const roundOver = room.status === "reveal" || room.status === "finished";

  let me = null;
  if (pid && players[pid]) {
    const round = pace ? paceRound(room, results, pid) : room.round;
    const cur = results[rkey(round, pid)];
    const answer = room.words[round];
    const hist = history(room, results, pid, { pid, isHost: false });
    me = {
      name: players[pid].name,
      round,
      started: pace ? !!cur : room.status === "playing",
      startedAt: pace ? cur?.startedAt ?? 0 : room.startedAt,
      guesses: cur?.guesses ?? [],
      tiles: cur && answer ? cur.guesses.map((g) => evaluate(g, answer)) : [],
      solved: !!cur?.solved,
      done: !!cur?.done,
      timeMs: cur?.timeMs ?? null,
      splits: cur?.splits ?? [],
      breakdown: cur?.breakdown ?? null,
      points: cur?.points ?? 0,
      last: pace ? hist.find((h) => h.round === round - 1) ?? null : null,
    };
  }

  const progress = Object.entries(players).map(([id, p]) => {
    const round = pace ? paceRound(room, results, id) : room.round;
    const r = results[rkey(round, id)];
    return {
      pid: id,
      name: p.name,
      round,
      attempts: r?.guesses.length ?? 0,
      started: !!r,
      done: pace ? round >= room.rounds : !!r?.done,
      solved: !!r?.solved,
      timeMs: r?.timeMs ?? null,
      points: r?.points ?? 0,
    };
  });

  const mine = pid ? results[rkey(room.round, pid)] : undefined;
  return NextResponse.json({
    pin: room.pin,
    hostName: room.hostName,
    mode: room.mode,
    status: room.status,
    round: room.round,
    rounds: room.rounds,
    timeLimit: room.timeLimit,
    vowels: room.vowels,
    startedAt: room.startedAt,
    serverNow: Date.now(),
    isHost,
    me,
    // Together mode: the word is shown once the round is over, or to a player who has finished it.
    word: !pace && (roundOver || mine?.done) ? room.words[room.round] : null,
    progress,
    leaderboard: leaderboard(players, results),
    playerCount: Object.keys(players).length,
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const { pin } = await ctx.params;
  try {
    const body = await req.json();
    switch (body.action) {
      case "join":
        return NextResponse.json({ pid: await joinRoom(pin, String(body.name || "")) });
      case "begin":
        return NextResponse.json({ round: await beginWord(pin, String(body.pid)) });
      case "guess": {
        const out = await submitGuess(pin, String(body.pid), String(body.guess || ""));
        if (out.invalid) return NextResponse.json({ invalid: true, error: "Not in word list" }, { status: 422 });
        return NextResponse.json(out);
      }
      case "start":
      case "next":
      case "endRound":
      case "endGame": {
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
