"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./client";
import type { Tile } from "./words";
import type { Row } from "@/components/Leaderboard";
import type { Breakdown } from "./scoring";

export type HistItem = {
  round: number;
  word: string | null;
  guesses: string[];
  tiles: Tile[][];
  solved: boolean;
  timeMs: number | null;
  breakdown: Breakdown;
  hidden: boolean;
};

export type RoomState = {
  pin: string;
  hostName: string;
  mode: "together" | "pace";
  status: "lobby" | "playing" | "reveal" | "finished";
  round: number;
  rounds: number;
  timeLimit: number;
  vowels: number | null;
  startedAt: number;
  serverNow: number;
  isHost: boolean;
  me: null | {
    name: string;
    round: number;
    started: boolean;
    startedAt: number;
    guesses: string[];
    tiles: Tile[][];
    solved: boolean;
    done: boolean;
    timeMs: number | null;
    splits: number[];
    breakdown: Breakdown | null;
    points: number;
    last: HistItem | null;
  };
  word: string | null;
  progress: {
    pid: string;
    name: string;
    round: number;
    attempts: number;
    started: boolean;
    done: boolean;
    solved: boolean;
    timeMs: number | null;
    points: number;
  }[];
  leaderboard: Row[];
  playerCount: number;
};

export function useRoom(pin: string, q: { pid?: string | null; hostKey?: string | null }) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState("");
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now());

  const refresh = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (q.pid) qs.set("pid", q.pid);
      if (q.hostKey) qs.set("hostKey", q.hostKey);
      const t0 = Date.now();
      const s = await api<RoomState>(`/api/rooms/${pin}?${qs}`);
      offset.current = s.serverNow - (t0 + Date.now()) / 2;
      setState(s);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [pin, q.pid, q.hostKey]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  const serverNow = now + offset.current;
  const remainingMs =
    state && state.status === "playing" && state.mode === "together"
      ? Math.max(0, state.startedAt + state.timeLimit * 1000 - serverNow)
      : 0;
  const elapsedMs =
    state && state.status === "playing" && state.mode === "together" ? Math.max(0, serverNow - state.startedAt) : 0;

  return { state, error, refresh, remainingMs, elapsedMs, serverNow };
}
