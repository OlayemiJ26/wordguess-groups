import { NextResponse } from "next/server";
import { isSubscribed, Scope, subscribe, unsubscribe, validSubscription, vapidKeys } from "@/lib/push";
import { getPlayers } from "@/lib/game";
import { currentMember } from "@/lib/league";
import { groupModeAvailable } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Public key the browser needs to subscribe. */
export async function GET() {
  if (!groupModeAvailable) return NextResponse.json({ error: "Notifications need the database connected" }, { status: 503 });
  return NextResponse.json({ publicKey: (await vapidKeys()).publicKey });
}

/** Works out who is subscribing: a group-game player (by player id) or a signed-in league member (by cookie). */
async function resolve(b: { scope?: string; pin?: string; pid?: string; code?: string }): Promise<{ scope: Scope; who: string }> {
  if (b.scope === "room") {
    const pin = String(b.pin || "");
    const pid = String(b.pid || "");
    const players = await getPlayers(pin);
    if (!players[pid]) throw new Error("You’re not in this game");
    return { scope: { kind: "room", id: pin }, who: pid };
  }
  if (b.scope === "league") {
    const code = String(b.code || "").toUpperCase();
    const me = await currentMember(code);
    if (!me) throw new Error("Sign in to this league first");
    return { scope: { kind: "league", id: code }, who: me.uid };
  }
  throw new Error("Unknown game");
}

export async function POST(req: Request) {
  try {
    const b = await req.json();
    const { scope, who } = await resolve(b);
    if (b.action === "subscribe") {
      if (!validSubscription(b.subscription)) throw new Error("Invalid subscription");
      await subscribe(scope, who, b.subscription);
      return NextResponse.json({ ok: true });
    }
    if (b.action === "unsubscribe") {
      await unsubscribe(scope, who, String(b.endpoint || ""));
      return NextResponse.json({ ok: true });
    }
    if (b.action === "status") {
      return NextResponse.json({ subscribed: await isSubscribed(scope, who, String(b.endpoint || "")) });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
