import { NextRequest, NextResponse } from "next/server";
import { loadLeague, matchState, mkey, requireMember, sideView } from "@/lib/league";

export const dynamic = "force-dynamic";

/** A player's league matches. Letters are shown only for matches both players have finished (or your own). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ code: string; uid: string }> }) {
  try {
    const { code, uid } = await ctx.params;
    const me = await requireMember(code);
    const u = { id: me.uid };
    const data = await loadLeague(code);
    if (!data) return NextResponse.json({ error: "League not found" }, { status: 404 });
    const { league: l, players, results } = data;
    if (!players[uid]) return NextResponse.json({ error: "Player not found" }, { status: 404 });
    const items = l.fixtures
      .filter((f) => (f.home === uid || f.away === uid) && results[mkey(f.id, uid)]?.done)
      .sort((a, b) => a.md - b.md)
      .map((f) => {
        const s = matchState(f, results);
        const visible = s.complete || l.status === "finished" || uid === u.id;
        const oppId = f.home === uid ? f.away : f.home;
        return {
          fid: f.id,
          md: f.md,
          opponent: players[oppId]?.name ?? "Removed player",
          complete: s.complete,
          myPts: visible ? (f.home === uid ? s.homePts : s.awayPts) : null,
          oppPts: s.complete ? (f.home === uid ? s.awayPts : s.homePts) : null,
          word: visible ? f.word : null,
          hidden: !visible,
          ...sideView(f, results[mkey(f.id, uid)], visible),
        };
      });
    return NextResponse.json({ name: players[uid].name, items });
  } catch (e) {
    const err = e as Error & { status?: number };
    return NextResponse.json({ error: err.message }, { status: err.status ?? 400 });
  }
}
