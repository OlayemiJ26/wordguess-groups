import { NextResponse } from "next/server";
import { currentUser, login, logout, publicUser, requestReset, resetPassword, signup } from "@/lib/auth";
import { appUrl } from "@/lib/email";
import { groupModeAvailable } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await currentUser();
  return NextResponse.json({ user: u ? publicUser(u) : null });
}

export async function POST(req: Request) {
  if (!groupModeAvailable) return NextResponse.json({ error: "Accounts need the Redis database connected" }, { status: 503 });
  try {
    const b = await req.json();
    if (b.action === "signup") {
      const u = await signup({ fullName: String(b.fullName || ""), email: String(b.email || ""), phone: String(b.phone || ""), password: String(b.password || "") }, appUrl(req));
      return NextResponse.json({ user: publicUser(u) });
    }
    if (b.action === "login") {
      const u = await login(String(b.email || ""), String(b.password || ""));
      return NextResponse.json({ user: publicUser(u) });
    }
    if (b.action === "forgot") {
      await requestReset(String(b.email || ""), appUrl(req));
      return NextResponse.json({ ok: true });
    }
    if (b.action === "reset") {
      const u = await resetPassword(String(b.token || ""), String(b.password || ""));
      return NextResponse.json({ user: publicUser(u) });
    }
    if (b.action === "logout") {
      await logout();
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
