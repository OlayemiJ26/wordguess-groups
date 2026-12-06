"use client";
import { storage } from "./client";

/** Leagues this device has joined, so they're easy to find again (sign-in itself is a cookie). */
export type DeviceLeague = { code: string; name: string };

export function deviceLeagues(): DeviceLeague[] {
  try {
    return JSON.parse(storage.get("wr:leagues") || "[]");
  } catch {
    return [];
  }
}
export function rememberLeague(code: string, name: string) {
  const list = deviceLeagues().filter((l) => l.code !== code);
  storage.set("wr:leagues", JSON.stringify([{ code, name }, ...list].slice(0, 30)));
}
