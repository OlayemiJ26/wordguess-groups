"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Board, REVEAL_MS, useSettled } from "@/components/Board";
import { Keyboard, letterStates } from "@/components/Keyboard";
import { Meaning } from "@/components/Meaning";
import { Leaderboard, Podium } from "@/components/Leaderboard";
import { Countdown } from "@/components/Countdown";
import { BreakdownLine } from "@/components/Modal";
import { NotifyButton } from "@/components/NotifyButton";
import { api, storage } from "@/lib/client";
import { HistItem, useRoom } from "@/lib/useRoom";
import { formatTime, isValidWord, Tile } from "@/lib/words";

export default function PlayerRoom() {
  const { pin } = useParams<{ pin: string }>();
  const router = useRouter();
  const [pid, setPid] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const p = storage.get(`wr:pid:${pin}`);
    if (!p) router.replace(`/join?pin=${pin}`);
    setPid(p);
  }, [pin, router]);

  const { state, error, refresh, remainingMs, elapsedMs, serverNow } = useRoom(pin, { pid });
  const [current, setCurrent] = useState("");
  const [toast, setToast] = useState("");
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  // Own-pace mode: keep the finished board on screen while its last row flips.
  const [hold, setHold] = useState<null | { guesses: string[]; tiles: Tile[][] }>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const roundRef = useRef(-1);

  const me = state?.me ?? null;
  const pace = state?.mode === "pace";
  const myRound = me?.round ?? -1;
  useEffect(() => {
    if (myRound !== roundRef.current) {
      roundRef.current = myRound;
      setCurrent("");
    }
  }, [myRound]);

  const boardGuesses = hold?.guesses ?? me?.guesses ?? [];
  const boardTiles = hold?.tiles ?? me?.tiles ?? [];
  const settled = useSettled(boardGuesses.length);
  const revealing = settled < boardGuesses.length;

  const paceRemaining = pace && me?.started ? Math.max(0, me.startedAt + (state?.timeLimit ?? 0) * 1000 - serverNow) : 0;
  const paceElapsed = pace && me?.started ? Math.max(0, serverNow - me.startedAt) : 0;
  const remaining = pace ? paceRemaining : remainingMs;

  const canPlay =
    !!state && state.status === "playing" && !!me && !me.done && !hold && me.round < state.rounds && (pace ? me.started : true) && remaining > 0;

  const flash = (m: string) => {
    setToast(m);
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
          const out = await api<{ result: { done: boolean }; tiles: Tile[][]; round: number }>(`/api/rooms/${pin}`, {
            action: "guess",
            pid,
            guess: current,
          });
          setCurrent("");
          if (pace && out.result.done) {
            setHold({ guesses: [...(me?.guesses ?? []), current], tiles: out.tiles });
            setTimeout(() => setHold(null), REVEAL_MS + 400);
          }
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
    [canPlay, busy, revealing, current, pin, pid, refresh, pace, me?.guesses]
  );

  const begin = async () => {
    setBusy(true);
    try {
      await api(`/api/rooms/${pin}`, { action: "begin", pid });
      await refresh();
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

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
  if (!me)
    return (
      <div className="card center stack" style={{ maxWidth: 420, margin: "40px auto" }}>
        <h2>You’re not in this game yet</h2>
        <Link className="btn" href={`/join?pin=${pin}`}>
          Join game {pin}
        </Link>
      </div>
    );

  const lb = (opts: { defaultOpen?: boolean; collapsible?: boolean; title?: string } = {}) => (
    <Leaderboard rows={state.leaderboard} me={pid} pin={pin} viewer={{ pid }} {...opts} />
  );
  const myRank = state.leaderboard.findIndex((r) => r.pid === pid) + 1;
  const modeLabel = pace ? "Own pace" : "Together";

  if (state.status === "lobby")
    return (
      <div className="stack center" style={{ maxWidth: 560, margin: "30px auto" }}>
        <h1>You’re in, {me.name}!</h1>
        <p className="muted">
          Waiting for {state.hostName} to start. {modeLabel} mode · {state.rounds} words · up to {state.timeLimit / 60} min each.
        </p>
        <div className="banner small" style={{ textAlign: "left" }}>
          {pace
            ? "Own pace: you move on to the next word as soon as you finish one. Each word has its own clock."
            : "Together: everyone plays the same word at the same time, and the round ends when everyone’s done or time runs out."}{" "}
          <Link href="/how-to-play" target="_blank">
            How to play & scoring
          </Link>
        </div>
        <div className="card stack" style={{ alignItems: "center", gap: 6 }}>
          <NotifyButton scope={{ kind: "room", pin, pid: pid! }} />
          <span className="muted small">Switch apps while you wait and we’ll ping you the moment it starts.</span>
        </div>
        <div className="card">
          <h3>
            {state.playerCount} player{state.playerCount === 1 ? "" : "s"} in the lobby
          </h3>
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
      <div className="stack" style={{ maxWidth: 760, margin: "0 auto" }}>
        <h1 className="center">Final results</h1>
        <p className="center muted">
          You finished <b>#{myRank}</b> of {state.leaderboard.length}.
        </p>
        <Podium rows={state.leaderboard.map((r) => ({ key: r.pid, name: r.name, points: r.points }))} />
        {lb({ collapsible: false, title: "Final leaderboard" })}
        {state.word && (
          <div className="center">
            Last word: <b>{state.word.toUpperCase()}</b> <Meaning word={state.word} />
          </div>
        )}
        <div className="center">
          <Link className="btn" href="/">
            Back home
          </Link>
        </div>
      </div>
    );

  const roundLabel = pace
    ? `Word ${Math.min(me.round + 1, state.rounds)} of ${state.rounds}`
    : `Round ${state.round + 1} of ${state.rounds}`;

  if (state.status === "reveal")
    return (
      <div className="stack" style={{ maxWidth: 760, margin: "0 auto" }}>
        <div className="card result stack" style={{ alignItems: "center" }}>
          <div className="muted">{roundLabel} — the word was</div>
          <div className="word">{state.word?.toUpperCase()}</div>
          <div>
            {me.solved
              ? `✅ You got it in ${me.guesses.length} ${me.guesses.length === 1 ? "guess" : "guesses"}, ${formatTime(me.timeMs!)}`
              : "❌ You didn’t get this one"}
          </div>
          <BreakdownLine b={me.breakdown} />
          {state.word && <Meaning word={state.word} />}
        </div>
        {lb({ defaultOpen: true })}
        <p className="center muted">Waiting for the host to start the next round…</p>
        {pid && (
          <div className="center">
            <NotifyButton scope={{ kind: "room", pin, pid }} label="Notify me when the next round starts" />
          </div>
        )}
      </div>
    );

  // ---- playing ----
  const allDone = pace && me.round >= state.rounds && !hold;
  const showLast = pace && !hold && !me.started && me.last;

  return (
    <div className="game">
      {toast && <div className="toast">{toast}</div>}
      <div className="topstrip">{lb()}</div>
      {pid && (
        <div className="topstrip" style={{ display: "flex", justifyContent: "flex-end", marginTop: -6 }}>
          <NotifyButton scope={{ kind: "room", pin, pid }} compact />
        </div>
      )}

      {allDone ? (
        <div className="stack" style={{ width: "100%", maxWidth: 560 }}>
          {me.last && <ResultCard item={me.last} />}
          <div className="card center">
            <h2>🎉 You’ve finished all {state.rounds} words!</h2>
            <p className="muted">
              {state.progress.filter((p) => p.done).length} of {state.playerCount} players finished. Final results appear when
              everyone’s done or the host ends the game.
            </p>
          </div>
        </div>
      ) : pace && !me.started && !hold ? (
        <div className="stack" style={{ width: "100%", maxWidth: 560 }}>
          {showLast && <ResultCard item={me.last!} />}
          <div className="card center stack" style={{ alignItems: "center" }}>
            <div className="muted">{roundLabel}</div>
            <button className="btn big green" disabled={busy} onClick={begin}>
              {me.round === 0 ? "Start first word ▶" : "Next word ▶"}
            </button>
            <div className="muted small">Your {state.timeLimit / 60}-minute clock for this word starts when you press.</div>
          </div>
        </div>
      ) : (
        <>
          <div className="spread" style={{ width: "100%", maxWidth: 520 }}>
            <span className="muted">
              {roundLabel} · {modeLabel}
            </span>
            <Countdown ms={remaining} total={state.timeLimit} />
          </div>
          <Board guesses={boardGuesses} tiles={boardTiles} current={canPlay ? current : ""} shake={shake} />
          {!pace && me.done && !revealing ? (
            <div className="card result stack" style={{ width: "100%", maxWidth: 520, alignItems: "center" }}>
              <div>{me.solved ? "🎉 Solved!" : "Out of guesses — the word was"}</div>
              <div className="word">{state.word?.toUpperCase()}</div>
              {me.solved && (
                <div>
                  Time: <b>{formatTime(me.timeMs!)}</b> · {me.guesses.length} {me.guesses.length === 1 ? "guess" : "guesses"}
                </div>
              )}
              <BreakdownLine b={me.breakdown} />
              <Splits splits={me.splits} />
              {state.word && <Meaning word={state.word} />}
              <p className="muted small" style={{ margin: 0 }}>
                {state.progress.filter((p) => p.done).length} of {state.playerCount} players finished · waiting for the round to end
              </p>
            </div>
          ) : (
            <>
              <div className="muted small">
                ⏱ {formatTime(pace ? paceElapsed : elapsedMs)} elapsed · {6 - boardGuesses.length} guesses left
              </div>
              <Keyboard
                onKey={onKey}
                states={letterStates(boardGuesses.slice(0, settled), boardTiles.slice(0, settled))}
                disabled={!canPlay}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

function Splits({ splits }: { splits: number[] }) {
  return (
    <div className="splits">
      {splits.map((s, i) => (
        <span key={i}>
          #{i + 1} {formatTime(s - (splits[i - 1] ?? 0))}
        </span>
      ))}
    </div>
  );
}

function ResultCard({ item }: { item: HistItem }) {
  return (
    <div className="card result stack" style={{ alignItems: "center" }}>
      <div className="muted">Word {item.round + 1}</div>
      <div>{item.solved ? `🎉 Solved in ${item.guesses.length} ${item.guesses.length === 1 ? "guess" : "guesses"}, ${formatTime(item.timeMs ?? 0)}` : "Not this time — the word was"}</div>
      <div className="word">{item.word?.toUpperCase()}</div>
      <BreakdownLine b={item.breakdown} />
      {item.word && <Meaning word={item.word} />}
    </div>
  );
}
