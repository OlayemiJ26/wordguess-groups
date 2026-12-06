import { NextRequest, NextResponse } from "next/server";
import { getUser, requireUser } from "@/lib/auth";
import {
  dayIndex,
  deadlineDate,
  londonDate,
  endLeague,
  joinLeague,
  loadLeague,
  matchState,
  MIN_PLAYERS,
  removePlayer,
  startLeague,
  table,
  unlocked,
} from "@/lib/league";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const u = await requireUser();
    const { code } = await ctx.params;
    const data = await loadLeague(code);
    if (!data) return NextResponse.json({ error: "No league found with that code" }, { status: 404 });
    const { league: l, players, results } = data;
    const owner = await getUser(l.ownerId);
    const name = (uid: string) => players[uid]?.name ?? "Removed player";
    return NextResponse.json({
      code: l.code,
      name: l.name,
      ownerName: owner?.fullName ?? "",
      isOwner: l.ownerId === u.id,
      isPlayer: !!players[u.id],
      myId: u.id,
      schedule: l.schedule,
      timeLimit: l.timeLimit,
      vowels: l.vowels,
      status: l.status,
      minPlayers: MIN_PLAYERS,
      dayIndex: dayIndex(l),
      deadlineDays: l.deadlineDays ?? null,
      today: londonDate(),
      matchdays: l.matchdays,
      players: Object.entries(players).map(([uid, p]) => ({ uid, name: p.name })),
      table: table(l, players, results),
      fixtures: l.fixtures.map((f) => {
        const s = matchState(f, results);
        const mineSide = f.home === u.id ? "home" : f.away === u.id ? "away" : null;
        return {
          id: f.id,
          md: f.md,
          home: f.home,
          away: f.away,
          homeName: name(f.home),
          awayName: name(f.away),
          unlocked: unlocked(l, f),
          homeDone: s.homeDone,
          awayDone: s.awayDone,
          complete: s.complete,
          outcome: s.complete ? s.outcome : null,
          homeForfeit: s.homeForfeit,
          awayForfeit: s.awayForfeit,
          deadline: deadlineDate(l, f),
          // Scores show once both have played (a player always sees their own)
          homePts: s.complete || (mineSide === "home" && s.homeDone) ? s.homePts : null,
          awayPts: s.complete || (mineSide === "away" && s.awayDone) ? s.awayPts : null,
          mine: mineSide,
        };
      }),
    });
  } catch (e) {
    const err = e as Error & { status?: number };
    return NextResponse.json({ error: err.message }, { status: err.status ?? 400 });
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const u = await requireUser();
    const { code } = await ctx.params;
    const b = await req.json();
    if (b.action === "join") await joinLeague(code, u);
    else if (b.action === "start") await startLeague(code, u);
    else if (b.action === "end") await endLeague(code, u);
    else if (b.action === "remove") await removePlayer(code, u, String(b.uid));
    else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e as Error & { status?: number };
    return NextResponse.json({ error: err.message }, { status: err.status ?? 400 });
  }
}
