"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Board } from "@/components/Board";
import { Keyboard, letterStates } from "@/components/Keyboard";
import { Meaning } from "@/components/Meaning";
import { Leaderboard, Podium } from "@/components/Leaderboard";
import { Countdown } from "@/components/Countdown";
import { api, storage } from "@/lib/client";
import { useRoom } from "@/lib/useRoom";
import { formatTime, isValidWord } from "@/lib/words";

export default function PlayerRoom() {
  const { pin } = useParams<{ pin: string }>();
  const router = useRouter();
  const [pid, setPid] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const p = storage.get(`wr:pid:${pin}`);
    if (!p) router.replace(`/join?pin=${pin}`);
    setPid(p);
  }, [pin, router]);

  const { state, error, refresh, remainingMs, elapsedMs } = useRoom(pin, { pid });
  const [current, setCurrent] = useState("");
  const [toast, setToast] = useState("");
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const roundRef = useRef(-1);

  useEffect(() => {
    if (state && state.round !== roundRef.current) {
      roundRef.current = state.round;
      setCurrent("");
    }
  }, [state]);

  const flash = (m: string) => {
    setToast(m);
    setShake(true);
    setTimeout(() => setShake(false), 400);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1600);
  };

  const canPlay = !!state && state.status === "playing" && !!state.me && !state.me.done && remainingMs > 0;

  const onKey = useCallback(
    async (k: string) => {
      if (!canPlay || busy) return;
      if (k === "back") return setCurrent((c) => c.slice(0, -1));
      if (k === "enter") {
        if (current.length < 5) return flash("Not enough letters");
        if (!isValidWord(current)) return flash("Not in word list");
        setBusy(true);
        try {
          await api(`/api/rooms/${pin}`, { action: "guess", pid, guess: current });
          setCurrent("");
        } catch (e) {
          flash((e as Error).message);
        } finally {
          await refresh();
          setBusy(false);
        }
        return;
      }
      setCurrent((c) => (c.length < 5 ? c + k : c));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canPlay, busy, current, pin, pid, refresh]
  );

  if (error && !state)
    return (
      <div className="card center stack" style={{ maxWidth: 420, margin: "40px auto" }}>
        <h2>{error}</h2>
        <Link className="btn" href="/join">
          Try another PIN
        </Link>
      </div>
    );
  if (!state || pid === undefined) return <p className="center muted">Loading…</p>;
  if (!state.me)
    return (
      <div className="card center stack" style={{ maxWidth: 420, margin: "40px auto" }}>
        <h2>You’re not in this game yet</h2>
        <Link className="btn" href={`/join?pin=${pin}`}>
          Join game {pin}
        </Link>
      </div>
    );

  const me = state.me;
  const myRank = state.leaderboard.findIndex((r) => r.pid === pid) + 1;

  if (state.status === "lobby")
    return (
      <div className="stack center" style={{ maxWidth: 560, margin: "30px auto" }}>
        <h1>You’re in, {me.name}!</h1>
        <p className="muted">Waiting for {state.hostName} to start. {state.rounds} rounds · up to {state.timeLimit / 60} min each.</p>
        <div className="card">
          <h3>{state.playerCount} player{state.playerCount === 1 ? "" : "s"} in the lobby</h3>
          <div className="players" style={{ justifyContent: "center" }}>
            {state.progress.map((p) => (
              <span className="p" key={p.pid}>
                {p.name}
              </span>
            ))}
          </div>
        </div>
      </div>
    );

  if (state.status === "finished")
    return (
      <div className="stack" style={{ maxWidth: 720, margin: "0 auto" }}>
        <h1 className="center">Final results</h1>
        <p className="center muted">
          You finished <b>#{myRank}</b> of {state.leaderboard.length}. The last word was <b>{state.word?.toUpperCase()}</b>.
        </p>
        <Podium rows={state.leaderboard} />
        <Leaderboard rows={state.leaderboard} me={pid!} />
        <div className="center">
          <Meaning word={state.word!} />
        </div>
        <div className="center">
          <Link className="btn" href="/">
            Back home
          </Link>
        </div>
      </div>
    );

  const roundLabel = `Round ${state.round + 1} of ${state.rounds}`;

  if (state.status === "reveal")
    return (
      <div className="stack" style={{ maxWidth: 720, margin: "0 auto" }}>
        <div className="card result stack" style={{ alignItems: "center" }}>
          <div className="muted">{roundLabel} — the word was</div>
          <div className="word">{state.word?.toUpperCase()}</div>
          <div>
            {me.solved
              ? `✅ You got it in ${me.guesses.length} ${me.guesses.length === 1 ? "guess" : "guesses"}, ${formatTime(me.timeMs!)} (+${me.points})`
              : "❌ You didn’t get this one"}
          </div>
          <Meaning word={state.word!} />
        </div>
        <Leaderboard rows={state.leaderboard} me={pid!} limit={10} />
        <p className="center muted">Waiting for the host to start the next round…</p>
      </div>
    );

  // playing
  return (
    <div className="game">
      {toast && <div className="toast">{toast}</div>}
      <div className="spread" style={{ width: "100%", maxWidth: 520 }}>
        <span className="muted">{roundLabel}</span>
        <Countdown ms={remainingMs} total={state.timeLimit} />
      </div>
      <Board guesses={me.guesses} tiles={me.tiles} current={canPlay ? current : ""} shake={shake} />
      {me.done ? (
        <div className="card result stack" style={{ width: "100%", maxWidth: 520, alignItems: "center" }}>
          <div>{me.solved ? "🎉 Solved!" : "Out of guesses — the word was"}</div>
          <div className="word">{state.word?.toUpperCase()}</div>
          {me.solved && (
            <div>
              Time: <b>{formatTime(me.timeMs!)}</b> · {me.guesses.length} {me.guesses.length === 1 ? "guess" : "guesses"} · <b>+{me.points}</b> pts
            </div>
          )}
          <div className="splits">
            {me.splits.map((s, i) => (
              <span key={i}>
                #{i + 1} {formatTime(s - (me.splits[i - 1] ?? 0))}
              </span>
            ))}
          </div>
          <Meaning word={state.word!} />
          <p className="muted" style={{ margin: 0 }}>
            {state.progress.filter((p) => p.done).length} of {state.playerCount} players finished · waiting for the round to end
          </p>
        </div>
      ) : (
        <>
          <div className="muted" style={{ fontSize: 13 }}>
            ⏱ {formatTime(elapsedMs)} elapsed · {6 - me.guesses.length} guesses left
          </div>
          <Keyboard onKey={onKey} states={letterStates(me.guesses, me.tiles)} disabled={!canPlay} />
        </>
      )}
    </div>
  );
}
