"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Meaning } from "@/components/Meaning";
import { Leaderboard, Podium } from "@/components/Leaderboard";
import { Countdown } from "@/components/Countdown";
import { api, storage } from "@/lib/client";
import { useRoom } from "@/lib/useRoom";
import { formatTime, VOWEL_OPTIONS } from "@/lib/words";

export default function HostRoom() {
  const { pin } = useParams<{ pin: string }>();
  const [hostKey, setHostKey] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setHostKey(storage.get(`wr:host:${pin}`));
    setOrigin(window.location.origin);
  }, [pin]);

  const { state, error, refresh, remainingMs } = useRoom(pin, { hostKey });

  const act = async (action: "start" | "next" | "endRound" | "endGame") => {
    if (action === "endGame" && !confirm("End the game now for everyone? Final results will be shown.")) return;
    setBusy(true);
    try {
      await api(`/api/rooms/${pin}`, { action, hostKey });
      await refresh();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !state) return <p className="center error">{error}</p>;
  if (!state) return <p className="center muted">Loading…</p>;
  if (!state.isHost)
    return (
      <div className="card center stack" style={{ maxWidth: 440, margin: "40px auto" }}>
        <h2>Host controls are only available on the device that created this game.</h2>
        <Link className="btn" href={`/join?pin=${pin}`}>
          Join as a player instead
        </Link>
      </div>
    );

  const pace = state.mode === "pace";
  const joinUrl = `${origin}/join?pin=${pin}`;
  const vowelLabel = VOWEL_OPTIONS.find((o) => o.value === state.vowels)?.label ?? "Any";
  const summary = `${pace ? "Own pace" : "Together"} mode · ${state.rounds} words · ${state.timeLimit / 60} min per word · words: ${vowelLabel}`;
  const lb = (opts: { defaultOpen?: boolean; collapsible?: boolean; title?: string } = {}) => (
    <Leaderboard rows={state.leaderboard} pin={pin} viewer={{ hostKey }} {...opts} />
  );
  const endGameBtn = (
    <button className="btn danger" disabled={busy} onClick={() => act("endGame")}>
      End game
    </button>
  );

  if (state.status === "lobby")
    return (
      <div className="stack" style={{ gap: 20 }}>
        <div className="pinbox">
          <div className="label">Join at {origin.replace(/^https?:\/\//, "")} with Game PIN:</div>
          <div className="pinnum">{pin}</div>
        </div>
        <div className="spread">
          <div className="muted">{summary}</div>
          <div className="rowflex">
            <button
              className="btn ghost"
              onClick={() => {
                navigator.clipboard?.writeText(joinUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied ✓" : "Copy invite link"}
            </button>
            {endGameBtn}
            <button className="btn green big" disabled={busy || state.playerCount === 0} onClick={() => act("start")}>
              Start game ▶
            </button>
          </div>
        </div>
        <div className="card">
          <h3>
            {state.playerCount} player{state.playerCount === 1 ? "" : "s"}
          </h3>
          {state.playerCount === 0 ? (
            <p className="muted">Waiting for players to join…</p>
          ) : (
            <div className="players">
              {state.progress.map((p) => (
                <span className="p" key={p.pid}>
                  {p.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );

  if (state.status === "playing") {
    const done = state.progress.filter((p) => p.done).length;
    return (
      <div className="stack">
        <div className="spread">
          <h2 style={{ margin: 0 }}>{pace ? "Own-pace game in progress" : `Round ${state.round + 1} of ${state.rounds}`}</h2>
          <div className="rowflex">
            {!pace && <Countdown ms={remainingMs} total={state.timeLimit} />}
            {!pace && (
              <button className="btn ghost" disabled={busy} onClick={() => act("endRound")}>
                End round now
              </button>
            )}
            {endGameBtn}
          </div>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {done} of {state.playerCount} {pace ? "finished all words" : "finished"} · PIN {pin} · {summary}
        </p>
        <div className="card">
          {state.progress.map((p) => (
            <div className="progress-row" key={p.pid}>
              <span className="nm">{p.name}</span>
              {pace && <span className="badge">{p.done ? "all done" : `word ${p.round + 1}/${state.rounds}`}</span>}
              {!p.done && (
                <span className="dots">
                  {Array.from({ length: 6 }, (_, i) => (
                    <i key={i} className={i < p.attempts ? "used" : ""} />
                  ))}
                </span>
              )}
              {pace ? (
                <span className="badge">{p.done ? "✓" : p.started ? "playing" : "between words"}</span>
              ) : p.done ? (
                p.solved ? (
                  <span className="badge win">{formatTime(p.timeMs!)}</span>
                ) : (
                  <span className="badge lose">out</span>
                )
              ) : (
                <span className="badge">playing</span>
              )}
            </div>
          ))}
        </div>
        {lb({ defaultOpen: true, title: "Live leaderboard" })}
      </div>
    );
  }

  const roundRows = [...state.progress].sort(
    (a, b) => b.points - a.points || Number(b.solved) - Number(a.solved) || (a.timeMs ?? 1e12) - (b.timeMs ?? 1e12)
  );

  return (
    <div className="stack">
      {state.status === "finished" && (
        <>
          <h1 className="center">🏆 Final leaderboard</h1>
          <Podium rows={state.leaderboard.map((r) => ({ key: r.pid, name: r.name, points: r.points }))} />
        </>
      )}
      {!pace && state.word && (
        <div className="card result stack" style={{ alignItems: "center" }}>
          <div className="muted">
            Round {state.round + 1} of {state.rounds} — the word was
          </div>
          <div className="word">{state.word.toUpperCase()}</div>
          <Meaning word={state.word} />
        </div>
      )}
      <div className={!pace && state.status === "reveal" ? "grid2" : ""}>
        {!pace && state.status === "reveal" && (
          <div className="card lb">
            <h3>This round</h3>
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th className="num">Guesses</th>
                  <th className="num">Time</th>
                  <th className="num">Points</th>
                </tr>
              </thead>
              <tbody>
                {roundRows.map((p) => (
                  <tr key={p.pid}>
                    <td>{p.name}</td>
                    <td className="num">{p.solved ? `${p.attempts}/6` : p.attempts ? "✗" : "—"}</td>
                    <td className="num">{p.solved ? formatTime(p.timeMs!) : "—"}</td>
                    <td className="num strong">{p.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {lb({ collapsible: false, title: state.status === "finished" ? "Final standings" : "Overall" })}
      </div>
      <div className="center rowflex" style={{ justifyContent: "center" }}>
        {state.status === "reveal" ? (
          <>
            {endGameBtn}
            <button className="btn big green" disabled={busy} onClick={() => act("next")}>
              Next round ({state.round + 2} of {state.rounds}) ▶
            </button>
          </>
        ) : (
          <Link className="btn big" href="/host">
            Host another game
          </Link>
        )}
      </div>
    </div>
  );
}
