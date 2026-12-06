import { NextRequest, NextResponse } from "next/server";
import { sendDailyReminders } from "@/lib/league";

export const dynamic = "force-dynamic";

/**
 * Daily reminder emails for daily leagues. Vercel Cron calls this once a day (see vercel.json)
 * and sends `Authorization: Bearer <CRON_SECRET>`. Without CRON_SECRET set, the job refuses to run.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await sendDailyReminders());
}
