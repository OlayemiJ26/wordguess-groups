"use client";
import { formatTime } from "@/lib/words";

export type Row = { pid: string; name: string; points: number; solved: number; attempts: number; timeMs: number; roundPoints?: number };

export function Leaderboard({ rows, me, limit, title = "Leaderboard" }: { rows: Row[]; me?: string; limit?: number; title?: string }) {
  const shown = limit ? rows.slice(0, limit) : rows;
  if (!rows.length) return null;
  return (
    <div className="card lb">
      <h3>{title}</h3>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th className="num">Solved</th>
            <th className="num">Guesses</th>
            <th className="num">Time</th>
            <th className="num">Points</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={r.pid} className={r.pid === me ? "me" : ""}>
              <td>{i < 3 && r.points > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1}</td>
              <td>{r.name}</td>
              <td className="num">{r.solved}</td>
              <td className="num">{r.attempts}</td>
              <td className="num">{r.solved ? formatTime(r.timeMs) : "—"}</td>
              <td className="num strong">
                {r.points}
                {r.roundPoints ? <span className="plus"> +{r.roundPoints}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {limit && rows.length > limit && me && !shown.some((r) => r.pid === me) && (
        <p className="muted">
          You’re #{rows.findIndex((r) => r.pid === me) + 1} of {rows.length}
        </p>
      )}
    </div>
  );
}

export function Podium({ rows }: { rows: Row[] }) {
  const top = [rows[1], rows[0], rows[2]];
  return (
    <div className="podium">
      {top.map((r, i) =>
        r ? (
          <div key={r.pid} className={`step s${i}`}>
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
