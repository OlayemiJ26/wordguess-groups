import { NextRequest, NextResponse } from "next/server";
import { sendAllTurnReminders } from "@/lib/league";

export const dynamic = "force-dynamic";

/**
 * "Your opponent is waiting" reminders. Vercel Cron calls this every 2 hours (12 once-a-day jobs in vercel.json,
 * because the Hobby plan allows each job to run once a day). Each reminder is sent at most once.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await sendAllTurnReminders());
}
