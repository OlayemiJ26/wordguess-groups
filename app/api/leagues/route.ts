import { NextResponse } from "next/server";
import { createLeague } from "@/lib/league";
import { groupModeAvailable } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!groupModeAvailable) return NextResponse.json({ error: "Leagues need the Upstash Redis database connected to this Vercel project. Open /api/health to check." }, { status: 503 });
  try {
    const b = await req.json();
    const vowels = b.vowels === null || b.vowels === undefined || b.vowels === "" ? null : Number(b.vowels);
    const { league, member } = await createLeague({
      fullName: String(b.fullName || ""),
      name: String(b.name || ""),
      schedule: b.schedule === "daily" ? "daily" : "live",
      timeLimit: Number(b.timeLimit) || 600,
      vowels: vowels !== null && vowels >= 0 && vowels <= 4 ? vowels : null,
      play: b.play !== false,
      deadlineDays: b.deadlineDays === null || b.deadlineDays === undefined || b.deadlineDays === "" ? null : Number(b.deadlineDays),
    });
    return NextResponse.json({ code: league.code, name: league.name, pin: member.pin, key: member.key });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
