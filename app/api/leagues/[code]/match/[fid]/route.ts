import { NextRequest, NextResponse } from "next/server";
import { beginMatch, requireMember, deadlineDate, guessMatch, loadLeague, matchState, mkey, sideView, unlocked } from "@/lib/league";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ code: string; fid: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { code, fid } = await ctx.params;
    const me = await requireMember(code);
    const u = { id: me.uid };
    const data = await loadLeague(code);
    if (!data) return NextResponse.json({ error: "League not found" }, { status: 404 });
    const { league: l, players, results } = data;
    const f = l.fixtures.find((x) => x.id === fid);
    if (!f) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    const home = results[mkey(f.id, f.home)];
    const away = results[mkey(f.id, f.away)];
    const complete = !!home?.done && !!away?.done;
    const finished = l.status === "finished";
    const meHome = f.home === u.id;
    const meAway = f.away === u.id;
    const myRes = meHome ? home : meAway ? away : undefined;
    const iFinished = !!myRes?.done;
    // You see your own grid; you see your opponent's once you've finished; others see both once the match is over.
    const showHome = meHome || complete || finished || (meAway && iFinished);
    const showAway = meAway || complete || finished || (meHome && iFinished);
    return NextResponse.json({
      league: { code: l.code, name: l.name, status: l.status, timeLimit: l.timeLimit, schedule: l.schedule },
      id: f.id,
      md: f.md,
      unlocked: unlocked(l, f),
      mySide: meHome ? "home" : meAway ? "away" : null,
      complete,
      outcome: complete ? matchState(f, results).outcome : null,
      deadline: deadlineDate(l, f),
      today: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()),
      homeForfeit: !!home?.forfeit,
      awayForfeit: !!away?.forfeit,
      word: complete || finished || iFinished ? f.word : null,
      home: { uid: f.home, name: players[f.home]?.name ?? "Removed player", ...sideView(f, home, showHome) },
      away: { uid: f.away, name: players[f.away]?.name ?? "Removed player", ...sideView(f, away, showAway) },
      serverNow: Date.now(),
    });
  } catch (e) {
    const err = e as Error & { status?: number };
    return NextResponse.json({ error: err.message }, { status: err.status ?? 400 });
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { code, fid } = await ctx.params;
    const me = await requireMember(code);
    const u = { id: me.uid };
    const b = await req.json();
    if (b.action === "begin") {
      await beginMatch(code, fid, u.id);
      return NextResponse.json({ ok: true });
    }
    if (b.action === "guess") {
      const out = await guessMatch(code, fid, u.id, String(b.guess || ""));
      if (out.invalid) return NextResponse.json({ invalid: true, error: "Not in word list" }, { status: 422 });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    const err = e as Error & { status?: number };
    return NextResponse.json({ error: err.message }, { status: err.status ?? 400 });
  }
}
