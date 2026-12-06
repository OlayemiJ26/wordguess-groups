import { NextResponse } from "next/server";
import { createRoom } from "@/lib/game";
import { groupModeAvailable } from "@/lib/store";

export async function POST(req: Request) {
  if (!groupModeAvailable)
    return NextResponse.json(
      { error: "Group mode isn't switched on yet: add Upstash Redis to this Vercel project (Storage tab) and redeploy." },
      { status: 503 }
    );
  try {
    const body = await req.json();
    const vowels = body.vowels === null || body.vowels === undefined || body.vowels === "" ? null : Number(body.vowels);
    const room = await createRoom({
      hostName: String(body.hostName || "Host"),
      rounds: Number(body.rounds) || 5,
      timeLimit: Number(body.timeLimit) || 600,
      vowels: vowels !== null && vowels >= 0 && vowels <= 4 ? vowels : null,
      mode: body.mode === "pace" ? "pace" : "together",
    });
    return NextResponse.json({ pin: room.pin, hostKey: room.hostKey });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
