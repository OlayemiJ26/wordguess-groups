"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";
import { formatTime, isValidWord, Tile } from "@/lib/words";
import { Board, MiniGrid, useSettled } from "@/components/Board";
import { Keyboard, letterStates } from "@/components/Keyboard";
import { Countdown } from "@/components/Countdown";
import { Meaning } from "@/components/Meaning";
import { BreakdownLine } from "@/components/Modal";

type Side = {
  uid: string;
  name: string;
  started: boolean;
  done: boolean;
  startedAt: number;
  solved: boolean;
  timeMs: number | null;
  points: number;
  breakdown: { solve: number; speed: number; attempts: number; total: number } | null;
  forfeit: boolean;
  lettersHidden: boolean;
  splits: number[];
  guesses: string[];
  tiles: Tile[][];
};
type MatchData = {
  league: { code: string; name: string; status: string; timeLimit: number; schedule: string };
  id: string;
  md: number;
  unlocked: boolean;
  mySide: "home" | "away" | null;
  complete: boolean;
  outcome: "home" | "away" | "draw" | "bothLose" | null;
  deadline: string | null;
  today: string;
  homeForfeit: boolean;
  awayForfeit: boolean;
  word: string | null;
  home: Side;
  away: Side;
  serverNow: number;
};

export default function MatchPage() {
  const { code, fid } = useParams<{ code: string; fid: string }>();
  const router = useRouter();
  const [m, setM] = useState<MatchData | null>(null);
  const [err, setErr] = useState("");
  const [current, setCurrent] = useState("");
  const [toast, setToast] = useState("");
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now());
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    try {
      const t0 = Date.now();
      const d = await api<MatchData>(`/api/leagues/${code}/match/${fid}`);
      offset.current = d.serverNow - (t0 + Date.now()) / 2;
      setM(d);
      setErr("");
    } catch (e) {
      if ((e as { status?: number }).status === 401) router.replace(`/league/${code}`);
      setErr((e as Error).message);
    }
  }, [code, fid, router]);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  const me = m?.mySide ? m[m.mySide] : null;
  const opp = m?.mySide ? m[m.mySide === "home" ? "away" : "home"] : null;
  const settled = useSettled(me?.guesses.length ?? 0);
  const revealing = !!me && settled < me.guesses.length;
  const remaining = me?.started && m ? Math.max(0, me.startedAt + m.league.timeLimit * 1000 - (now + offset.current)) : 0;
  const canPlay = !!me && me.started && !me.done && remaining > 0 && m?.league.status === "active";

  const flash = (t: string) => {
    setToast(t);
    setShake(true);
    setTimeout(() => setShake(false), 400);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1600);
  };

  const onKey = useCallback(
    async (k: string) => {
      if (!canPlay || busy || revealing) return;
      if (k === "back") return setCurrent((c) => c.slice(0, -1));
      if (k === "enter") {
        if (current.length < 5) return flash("Not enough letters");
        if (!isValidWord(current)) return flash("Not in word list");
        setBusy(true);
        try {
          await api(`/api/leagues/${code}/match/${fid}`, { action: "guess", guess: current });
          setCurrent("");
        } catch (e) {
          flash((e as Error).message);
        } finally {
          await load();
          setBusy(false);
        }
        return;
      }
      setCurrent((c) => (c.length < 5 ? c + k : c));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canPlay, busy, revealing, current, code, fid, load]
  );

  const begin = async () => {
    setBusy(true);
    try {
      await api(`/api/leagues/${code}/match/${fid}`, { action: "begin" });
      await load();
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (err && !m)
    return (
      <div className="card center stack" style={{ maxWidth: 440, margin: "40px auto" }}>
        <h2>{err}</h2>
        <Link className="btn" href={`/league/${code}`}>
          Back to league
        </Link>
      </div>
    );
  if (!m) return <p className="center muted">Loading…</p>;

  const header = (
    <div className="spread" style={{ width: "100%", maxWidth: 720 }}>
      <Link href={`/league/${code}`} className="muted">
        ← {m.league.name}
      </Link>
      <span className="muted">
        Matchday {m.md} · <b style={{ color: "var(--text)" }}>{m.home.name}</b> v <b style={{ color: "var(--text)" }}>{m.away.name}</b>
      </span>
    </div>
  );

  // ---- playing / about to play ----
  if (me && opp && (!me.done || revealing)) {
    if (!me.started)
      return (
        <div className="game">
          {header}
          {toast && <div className="toast">{toast}</div>}
          <div className="card center stack" style={{ maxWidth: 520, width: "100%", alignItems: "center" }}>
            <h2 style={{ margin: 0 }}>
              You v {opp.name}
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              You both get the same word. Whoever scores more points wins the match (3 pts). Equal scores are a draw (1 pt each).
            </p>
            {m.deadline && (
              <div className={`badge ${m.deadline === m.today ? "warn" : ""}`}>
                ⏰ {m.deadline === m.today ? "Last day to play this match!" : `Play by ${new Date(m.deadline + "T12:00:00Z").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })} or it counts as a loss`}
              </div>
            )}
            <div className="banner small">
              {opp.done
                ? `✅ ${opp.name} has played and scored ${opp.points} points${opp.forfeit ? " (missed the deadline)" : ""}. Their guesses stay hidden until you’ve played.`
                : `${opp.name} hasn’t played yet.`}
            </div>
            {!m.unlocked ? (
              <p className="muted">This matchday isn’t open yet.</p>
            ) : m.league.status !== "active" ? (
              <p className="muted">The league is no longer active.</p>
            ) : (
              <>
                <button className="btn big green" disabled={busy} onClick={begin}>
                  Start match ▶
                </button>
                <div className="muted small">Your {m.league.timeLimit / 60}-minute clock starts when you press. You can’t pause or restart.</div>
              </>
            )}
            <Link href="/how-to-play#scoring" className="muted small" target="_blank">
              How scoring works
            </Link>
          </div>
        </div>
      );
    return (
      <div className="game">
        {header}
        {toast && <div className="toast">{toast}</div>}
        <div className="spread" style={{ width: "100%", maxWidth: 520 }}>
          <span className="muted small">⏱ {formatTime(Math.max(0, now + offset.current - me.startedAt))}</span>
          <Countdown ms={remaining} total={m.league.timeLimit} />
        </div>
        <Board guesses={me.guesses} tiles={me.tiles} current={canPlay ? current : ""} shake={shake} />
        <Keyboard onKey={onKey} states={letterStates(me.guesses.slice(0, settled), me.tiles.slice(0, settled))} disabled={!canPlay} />
      </div>
    );
  }

  // ---- result / spectator view ----
  const mySideKey = m.mySide;
  const ff = (side: "home" | "away") => (side === "home" ? m.homeForfeit : m.awayForfeit);
  const nameOf = (side: "home" | "away") => m[side].name;
  let verdict: string;
  if (!m.complete) {
    verdict = me ? (me.done && ff(mySideKey!) ? "You missed the deadline for this match. It counts as a loss." : `Waiting for ${opp?.name} to play. You’ll see the result here.`) : "This match hasn’t been completed yet.";
  } else if (m.outcome === "bothLose") {
    verdict = "Neither player played before the deadline. Both lose.";
  } else if (m.outcome === "draw") {
    verdict = me ? "🤝 Draw. +1 point each" : "Draw";
  } else {
    const winner = m.outcome as "home" | "away";
    const loser = winner === "home" ? "away" : "home";
    const byForfeit = ff(loser) ? ` (${nameOf(loser)} missed the deadline)` : "";
    verdict = me ? (winner === mySideKey ? `🏆 You won! +3 points${byForfeit}` : `${nameOf(winner)} won this one${byForfeit}`) : `${nameOf(winner)} won${byForfeit}`;
  }

  return (
    <div className="stack" style={{ maxWidth: 760, margin: "0 auto" }}>
      {header}
      <div className="card result stack" style={{ alignItems: "center" }}>
        {m.word && (
          <>
            <div className="muted">The word was</div>
            <div className="word">{m.word.toUpperCase()}</div>
          </>
        )}
        <div className="score" style={{ fontSize: 28, fontWeight: 900 }}>
          {m.home.done ? m.home.points : "–"} : {m.away.done ? m.away.points : "–"}
        </div>
        <div>
          <b>{verdict}</b>
        </div>
        {m.word && <Meaning word={m.word} />}
      </div>
      <div className="vs">
        {[m.home, m.away].map((sd) => (
          <div className="card" key={sd.uid}>
            <div className="spread">
              <b>
                {sd.name}
                {m.mySide && sd.uid === (m.mySide === "home" ? m.home.uid : m.away.uid) ? " (you)" : ""}
              </b>
              <span className="badge">{(sd.uid === m.home.uid ? m.homeForfeit : m.awayForfeit) ? "⏰ missed deadline" : sd.done ? (sd.solved ? `✅ ${formatTime(sd.timeMs ?? 0)}` : "❌ not solved") : sd.started ? "playing" : "not played"}</span>
            </div>
            {sd.guesses.length ? (
              <MiniGrid guesses={sd.guesses} tiles={sd.tiles} />
            ) : (
              <p className="muted small">{sd.lettersHidden ? "🔒 Guesses hidden until both players have played" : sd.done ? "—" : "Not played yet"}</p>
            )}
            {sd.done && <BreakdownLine b={sd.breakdown} />}
          </div>
        ))}
      </div>
      <div className="center">
        <Link className="btn" href={`/league/${code}`}>
          Back to league table
        </Link>
      </div>
    </div>
  );
}
