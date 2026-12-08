import { NextRequest, NextResponse } from "next/server";
import {
  currentMember,
  dayIndex,
  deadlineDate,
  endLeague,
  reopenLeague,
  joinLeague,
  loadLeague,
  londonDate,
  matchState,
  MIN_PLAYERS,
  remindSoon,
  removePlayer,
  requireMember,
  signIn,
  signInWithKey,
  signOut,
  startLeague,
  table,
  unlocked,
} from "@/lib/league";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ code: string }> };

const fail = (e: unknown) => {
  const err = e as Error & { status?: number };
  return NextResponse.json({ error: err.message }, { status: err.status ?? 400 });
};

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { code } = await ctx.params;
    const data = await loadLeague(code);
    if (!data) return NextResponse.json({ error: "No league found with that code" }, { status: 404 });
    const { league: l, members, players, results } = data;
    const me = await currentMember(l.code);
    remindSoon(l, members, results);
    const base = {
      code: l.code,
      name: l.name,
      ownerName: members[l.ownerId]?.name ?? "",
      schedule: l.schedule,
      timeLimit: l.timeLimit,
      vowels: l.vowels,
      status: l.status,
      endedEarly: !!l.endedEarly,
      minPlayers: MIN_PLAYERS,
      deadlineDays: l.deadlineDays ?? null,
      // names only, so people can pick themselves when signing back in
      memberNames: Object.values(members).map((m) => m.name).sort(),
      playerCount: Object.keys(players).length,
    };
    if (!me) return NextResponse.json({ ...base, me: null });

    const name = (uid: string) => members[uid]?.name ?? "Removed player";
    return NextResponse.json({
      ...base,
      me: { uid: me.uid, name: me.name, pin: me.pin, key: me.key, playing: me.playing },
      isOwner: l.ownerId === me.uid,
      isPlayer: me.playing,
      myId: me.uid,
      dayIndex: dayIndex(l),
      today: londonDate(),
      matchdays: l.matchdays,
      players: Object.entries(players).map(([uid, p]) => ({ uid, name: p.name })),
      // The organiser can look up anyone's PIN, to help players who've lost theirs
      pins: l.ownerId === me.uid ? Object.entries(members).map(([uid, m]) => ({ uid, name: m.name, pin: m.pin })) : null,
      table: table(l, players, results),
      fixtures: l.fixtures.map((f) => {
        const s = matchState(f, results);
        const mineSide = f.home === me.uid ? "home" : f.away === me.uid ? "away" : null;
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
          // Each player's points show as soon as they've played; the letters stay hidden until the match is complete
          homePts: s.homeDone ? s.homePts : null,
          awayPts: s.awayDone ? s.awayPts : null,
          mine: mineSide,
        };
      }),
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { code } = await ctx.params;
    const b = await req.json();
    switch (b.action) {
      case "join": {
        const { member } = await joinLeague(code, String(b.fullName || ""));
        return NextResponse.json({ pin: member.pin, key: member.key });
      }
      case "signin":
        await signIn(code, String(b.name || ""), String(b.pin || ""));
        return NextResponse.json({ ok: true });
      case "link":
        await signInWithKey(code, String(b.key || ""));
        return NextResponse.json({ ok: true });
      case "signout":
        await signOut(code);
        return NextResponse.json({ ok: true });
    }
    const me = await requireMember(code);
    if (b.action === "start") await startLeague(code, me.uid);
    else if (b.action === "end") await endLeague(code, me.uid);
    else if (b.action === "reopen") await reopenLeague(code, me.uid);
    else if (b.action === "remove") await removePlayer(code, me.uid, String(b.uid));
    else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
