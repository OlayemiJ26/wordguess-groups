"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { formatTime } from "@/lib/words";
import type { Tile } from "@/lib/words";
import { api } from "@/lib/client";
import { MiniGrid } from "./Board";
import { BreakdownLine, Modal } from "./Modal";

export type Row = {
  pid: string;
  name: string;
  points: number;
  played: number;
  solved: number;
  attempts: number;
  timeMs: number;
  solvePts: number;
  speedPts: number;
  attemptPts: number;
};

export const medal = (i: number, pts: number) => (i < 3 && pts > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1);

/** Group-game leaderboard. Collapsible, with a summary and a detailed view; tap a player to see their words. */
export function Leaderboard({
  rows,
  me,
  pin,
  viewer,
  title = "Leaderboard",
  collapsible = true,
  defaultOpen = false,
}: {
  rows: Row[];
  me?: string | null;
  pin: string;
  viewer: { pid?: string | null; hostKey?: string | null };
  title?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen || !collapsible);
  const [detailed, setDetailed] = useState(false);
  const [target, setTarget] = useState<Row | null>(null);
  const rank = me ? rows.findIndex((r) => r.pid === me) + 1 : 0;
  const mine = rows.find((r) => r.pid === me);

  return (
    <div className="card lb">
      <button className="lb-head" onClick={() => collapsible && setOpen(!open)} aria-expanded={open}>
        <span>
          🏆 <b>{title}</b>
          {mine && (
            <span className="muted">
              {" "}
              · you’re #{rank} of {rows.length} · {mine.points} pts
            </span>
          )}
        </span>
        {collapsible && <span className="muted small">{open ? "Hide ▴" : "Show ▾"}</span>}
      </button>
      {open && (
        <>
          <div className="spread" style={{ margin: "10px 0 4px" }}>
            <div className="chips">
              <button className={`chip ${!detailed ? "on" : ""}`} onClick={() => setDetailed(false)}>
                Summary
              </button>
              <button className={`chip ${detailed ? "on" : ""}`} onClick={() => setDetailed(true)}>
                Detailed
              </button>
            </div>
            <Link href="/how-to-play#scoring" className="muted small" target="_blank">
              How scoring works
            </Link>
          </div>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  {detailed ? (
                    <>
                      <th className="num">Words</th>
                      <th className="num">Solved</th>
                      <th className="num" title="Solve bonus">✅ Solve</th>
                      <th className="num" title="Speed points">⚡ Speed</th>
                      <th className="num" title="Attempt points">🎯 Tries</th>
                      <th className="num">Avg time</th>
                      <th className="num">Total</th>
                    </>
                  ) : (
                    <>
                      <th className="num">Solved</th>
                      <th className="num">Points</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.pid} className={`click ${r.pid === me ? "me" : ""}`} onClick={() => setTarget(r)} title="See this player’s words">
                    <td>{medal(i, r.points)}</td>
                    <td>
                      {r.name} <span className="muted small">›</span>
                    </td>
                    {detailed ? (
                      <>
                        <td className="num">{r.played}</td>
                        <td className="num">{r.solved}</td>
                        <td className="num">{r.solvePts}</td>
                        <td className="num">{r.speedPts}</td>
                        <td className="num">{r.attemptPts}</td>
                        <td className="num">{r.solved ? formatTime(r.timeMs / r.solved) : "—"}</td>
                        <td className="num strong">{r.points}</td>
                      </>
                    ) : (
                      <>
                        <td className="num">
                          {r.solved}/{r.played}
                        </td>
                        <td className="num strong">{r.points}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ margin: "8px 0 0" }}>
            Tap a player to see the words they played.
          </p>
        </>
      )}
      {target && <PlayerHistory pin={pin} target={target} viewer={viewer} onClose={() => setTarget(null)} />}
    </div>
  );
}

type HistItem = {
  round: number;
  word: string | null;
  guesses: string[];
  tiles: Tile[][];
  solved: boolean;
  timeMs: number | null;
  breakdown: { solve: number; speed: number; attempts: number; total: number };
  hidden: boolean;
};

function PlayerHistory({
  pin,
  target,
  viewer,
  onClose,
}: {
  pin: string;
  target: Row;
  viewer: { pid?: string | null; hostKey?: string | null };
  onClose: () => void;
}) {
  const [items, setItems] = useState<HistItem[] | null>(null);
  const [err, setErr] = useState("");
  const [round, setRound] = useState<number | "all">("all");
  useEffect(() => {
    const q = new URLSearchParams({ target: target.pid });
    if (viewer.pid) q.set("pid", viewer.pid);
    if (viewer.hostKey) q.set("hostKey", viewer.hostKey);
    api<{ items: HistItem[] }>(`/api/rooms/${pin}/history?${q}`)
      .then((d) => setItems(d.items))
      .catch((e) => setErr(e.message));
  }, [pin, target.pid, viewer.pid, viewer.hostKey]);

  const shown = items?.filter((i) => round === "all" || i.round === round) ?? [];
  return (
    <Modal title={`${target.name}’s words`} onClose={onClose}>
      {err && <p className="error">{err}</p>}
      {items === null && !err && <p className="muted">Loading…</p>}
      {items && items.length === 0 && <p className="muted">No finished words yet.</p>}
      {items && items.length > 1 && (
        <div className="chips" style={{ marginBottom: 10 }}>
          <button className={`chip ${round === "all" ? "on" : ""}`} onClick={() => setRound("all")}>
            All
          </button>
          {items.map((i) => (
            <button key={i.round} className={`chip ${round === i.round ? "on" : ""}`} onClick={() => setRound(i.round)}>
              Word {i.round + 1}
            </button>
          ))}
        </div>
      )}
      <div className="stack">
        {shown.map((i) => (
          <div key={i.round} className="hist">
            <div className="spread">
              <b>
                Word {i.round + 1}
                {i.word ? ` — ${i.word.toUpperCase()}` : ""}
              </b>
              <span className="small">{i.solved ? `✅ ${formatTime(i.timeMs ?? 0)}` : "❌ not solved"}</span>
            </div>
            {i.hidden ? (
              <p className="muted small">🔒 Letters stay hidden until you’ve finished this word too.</p>
            ) : (
              <MiniGrid guesses={i.guesses} tiles={i.tiles} />
            )}
            <BreakdownLine b={i.breakdown} />
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function Podium({ rows }: { rows: { name: string; points: number; key: string }[] }) {
  const top = [rows[1], rows[0], rows[2]];
  return (
    <div className="podium">
      {top.map((r, i) =>
        r ? (
          <div key={r.key} className={`step s${i}`}>
            <div className="pname">{r.name}</div>
            <div className="ppts">{r.points} pts</div>
            <div className="block">{i === 1 ? "1" : i === 0 ? "2" : "3"}</div>
          </div>
        ) : (
          <div key={i} className="step empty" />
        )
      )}
    </div>
  );
}
