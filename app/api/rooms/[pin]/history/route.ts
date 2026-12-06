import { NextRequest, NextResponse } from "next/server";
import { history, loadAll } from "@/lib/game";

export const dynamic = "force-dynamic";

/** A player's finished words. Letters are hidden for words the viewer could still be spoiled on. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ pin: string }> }) {
  const { pin } = await ctx.params;
  const q = req.nextUrl.searchParams;
  const target = q.get("target") || "";
  const pid = q.get("pid") || undefined;
  const hostKey = q.get("hostKey") || "";
  const data = await loadAll(pin);
  if (!data) return NextResponse.json({ error: "Game not found" }, { status: 404 });
  const { room, players, results } = data;
  if (!players[target]) return NextResponse.json({ error: "Player not found" }, { status: 404 });
  const isHost = !!hostKey && hostKey === room.hostKey;
  return NextResponse.json({
    name: players[target].name,
    rounds: room.rounds,
    items: history(room, results, target, { pid, isHost }),
  });
}
