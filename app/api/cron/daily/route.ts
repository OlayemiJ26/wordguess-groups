import { NextRequest, NextResponse } from "next/server";
import { sendDailyNotifications } from "@/lib/league";

export const dynamic = "force-dynamic";

/**
 * Morning notifications for daily leagues, called once a day by Vercel Cron (see vercel.json).
 * Safe to call more than once: each league is notified at most once per day.
 * If CRON_SECRET is set, Vercel sends it and anyone else is refused.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await sendDailyNotifications());
}
