import { NextResponse } from "next/server";
import { credsSource, groupModeAvailable, store } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Diagnostics: shows whether the database is connected. Lists variable NAMES only, never values. */
export async function GET() {
  let dbOk: boolean | null = null;
  let dbError: string | null = null;
  if (store.kind === "redis") {
    try {
      await store.set("health:ping", String(Date.now()), 60);
      dbOk = !!(await store.get("health:ping"));
    } catch (e) {
      dbOk = false;
      dbError = (e as Error).message.slice(0, 200);
    }
  }
  return NextResponse.json({
    database: store.kind === "redis" ? (dbOk ? "connected" : "configured but not reachable") : "NOT connected",
    groupGamesAndLeagues: groupModeAvailable ? "available" : "unavailable",
    foundVia: credsSource,
    dbError,
    vercelEnvironment: process.env.VERCEL_ENV ?? "local",
    relatedVariableNames: Object.keys(process.env).filter((k) => /KV|REDIS|UPSTASH/i.test(k)).sort(),
  });
}
