import { NextResponse } from "next/server";
import { currentUser, requireUser } from "@/lib/auth";
import { createLeague, getLeague, getPlayers } from "@/lib/league";

export const dynamic = "force-dynamic";

/** The signed-in user's leagues. */
export async function GET() {
  const u = await currentUser();
  if (!u) return NextResponse.json({ leagues: [] });
  const leagues = (
    await Promise.all(
      u.leagues.map(async (code) => {
        const l = await getLeague(code);
        if (!l) return null;
        const players = await getPlayers(code);
        return {
          code: l.code,
          name: l.name,
          status: l.status,
          schedule: l.schedule,
          players: Object.keys(players).length,
          isOwner: l.ownerId === u.id,
        };
      })
    )
  ).filter(Boolean);
  return NextResponse.json({ leagues });
}

export async function POST(req: Request) {
  try {
    const u = await requireUser();
    const b = await req.json();
    const vowels = b.vowels === null || b.vowels === undefined || b.vowels === "" ? null : Number(b.vowels);
    const l = await createLeague(u, {
      name: String(b.name || ""),
      schedule: b.schedule === "daily" ? "daily" : "live",
      timeLimit: Number(b.timeLimit) || 600,
      vowels: vowels !== null && vowels >= 0 && vowels <= 4 ? vowels : null,
      play: b.play !== false,
      deadlineDays: b.deadlineDays === null || b.deadlineDays === undefined || b.deadlineDays === "" ? null : Number(b.deadlineDays),
    });
    return NextResponse.json({ code: l.code });
  } catch (e) {
    const err = e as Error & { status?: number };
    return NextResponse.json({ error: err.message }, { status: err.status ?? 400 });
  }
}
