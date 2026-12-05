import { NextResponse } from "next/server";
import { store } from "@/lib/store";

/** Records a guest's solo game so session data is kept server-side. */
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const entry = {
      name: String(b.name || "Guest").slice(0, 20),
      session: String(b.session || "").slice(0, 40),
      word: String(b.word || "").slice(0, 5),
      solved: !!b.solved,
      attempts: Number(b.attempts) || 0,
      timeMs: Number(b.timeMs) || 0,
      at: Date.now(),
    };
    await store.lpush("solo:games", JSON.stringify(entry));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
