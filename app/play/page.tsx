"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Board, useSettled } from "@/components/Board";
import { BreakdownLine } from "@/components/Modal";
import { scoreWord } from "@/lib/scoring";
import { Keyboard, letterStates } from "@/components/Keyboard";
import { Meaning } from "@/components/Meaning";
import { api, getName, sessionId, setName, storage } from "@/lib/client";
import { evaluate, formatTime, isValidWord, pickWords, Tile, VOWEL_OPTIONS } from "@/lib/words";

type Stats = { played: number; won: number; streak: number; best: number | null; totalMs: number; dist: number[] };
const EMPTY: Stats = { played: 0, won: 0, streak: 0, best: null, totalMs: 0, dist: [0, 0, 0, 0, 0, 0] };

export default function Solo() {
  const [name, setN] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [vowels, setVowels] = useState<number | null>(null);
  const [answer, setAnswer] = useState("");
  const [guesses, setGuesses] = useState<string[]>([]);
  const [tiles, setTiles] = useState<Tile[][]>([]);
  const [current, setCurrent] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [splits, setSplits] = useState<number[]>([]);
  const [finished, setFinished] = useState<null | { won: boolean; ms: number }>(null);
  const [now, setNow] = useState(Date.now());
  const [toast, setToast] = useState("");
  const [shake, setShake] = useState(false);
  const [stats, setStats] = useState<Stats>(EMPTY);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settled = useSettled(guesses.length);
  const revealing = settled < guesses.length;

  useEffect(() => {
    setN(getName());
    try {
      const s = storage.get("wr:stats");
      if (s) setStats({ ...EMPTY, ...JSON.parse(s) });
    } catch {}
  }, []);

  const newWord = useCallback((v: number | null) => {
    setAnswer(pickWords(1, v)[0]);
    setGuesses([]);
    setTiles([]);
    setCurrent("");
    setStartedAt(null);
    setSplits([]);
    setFinished(null);
  }, []);

  useEffect(() => {
    newWord(vowels);
  }, [vowels, newWord]);

  useEffect(() => {
    if (!startedAt || finished) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [startedAt, finished]);

  const flash = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1600);
  };

  const finish = (won: boolean, finalGuesses: string[], ms: number) => {
    setFinished({ won, ms });
    const s: Stats = { ...stats, dist: [...stats.dist] };
    s.played++;
    if (won) {
      s.won++;
      s.streak++;
      s.totalMs += ms;
      s.dist[finalGuesses.length - 1]++;
      s.best = s.best === null ? ms : Math.min(s.best, ms);
    } else s.streak = 0;
    setStats(s);
    storage.set("wr:stats", JSON.stringify(s));
    api("/api/solo", {
      name,
      session: sessionId(),
      word: answer,
      solved: won,
      attempts: finalGuesses.length,
      timeMs: ms,
    }).catch(() => {});
  };

  const onKey = useCallback(
    (k: string) => {
      if (finished || !answer || revealing) return;
      if (k === "back") return setCurrent((c) => c.slice(0, -1));
      if (k === "enter") {
        if (current.length < 5) {
          flash("Not enough letters");
          setShake(true);
          setTimeout(() => setShake(false), 400);
          return;
        }
        if (!isValidWord(current)) {
          flash("Not in word list");
          setShake(true);
          setTimeout(() => setShake(false), 400);
          return;
        }
        const start = startedAt ?? Date.now();
        if (!startedAt) setStartedAt(start);
        const elapsed = Date.now() - start;
        const g = [...guesses, current];
        setGuesses(g);
        setTiles([...tiles, evaluate(current, answer)]);
        setSplits([...splits, elapsed]);
        setCurrent("");
        if (current === answer) finish(true, g, elapsed);
        else if (g.length >= 6) finish(false, g, elapsed);
        return;
      }
      if (!startedAt) setStartedAt(Date.now());
      setCurrent((c) => (c.length < 5 ? c + k : c));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, guesses, tiles, splits, answer, finished, startedAt, revealing]
  );

  if (name === null) return null;

  if (!name)
    return (
      <form
        className="card stack"
        style={{ maxWidth: 420, margin: "40px auto" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) {
            setName(draft);
            setN(draft.trim());
          }
        }}
      >
        <h2>Play as a guest</h2>
        <label htmlFor="n">Enter your name</label>
        <input id="n" autoFocus maxLength={20} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn" disabled={!draft.trim()}>
          Let’s go
        </button>
      </form>
    );

  const elapsed = finished ? finished.ms : startedAt ? now - startedAt : 0;
  const avg = stats.won ? stats.totalMs / stats.won : 0;

  return (
    <div className="grid2">
      <div className="game">
        {toast && <div className="toast">{toast}</div>}
        <div className="spread" style={{ width: "100%", maxWidth: 520 }}>
          <span className="muted">
            Playing as <b style={{ color: "var(--text)" }}>{name}</b>
          </span>
          <span className="timer">⏱ {formatTime(elapsed)}</span>
        </div>
        {!startedAt && <p className="muted" style={{ margin: 0 }}>The clock starts on your first letter.</p>}
        <Board guesses={guesses} tiles={tiles} current={current} shake={shake} />
        {finished && !revealing ? (
          <div className="card result stack" style={{ width: "100%", maxWidth: 520, alignItems: "center" }}>
            <div>{finished.won ? `🎉 Solved in ${guesses.length} ${guesses.length === 1 ? "guess" : "guesses"}` : "Out of guesses — the word was"}</div>
            <div className="word">{answer.toUpperCase()}</div>
            {finished.won && (
              <div>
                Time: <b>{formatTime(finished.ms)}</b>
              </div>
            )}
            {finished.won && (
              <>
                <BreakdownLine b={scoreWord(true, guesses.length, finished.ms, 600000)} />
                <div className="muted small">Score as it would count in a 10-minute group round</div>
              </>
            )}
            <div className="splits">
              {splits.map((s, i) => (
                <span key={i}>
                  #{i + 1} {formatTime(s - (splits[i - 1] ?? 0))}
                </span>
              ))}
            </div>
            <div className="rowflex" style={{ justifyContent: "center" }}>
              <Meaning word={answer} />
              <button className="btn" onClick={() => newWord(vowels)}>
                Next word →
              </button>
            </div>
          </div>
        ) : (
          <Keyboard onKey={onKey} states={letterStates(guesses.slice(0, settled), tiles.slice(0, settled))} />
        )}
      </div>

      <div className="stack">
        <div className="card stack">
          <h3>Word type</h3>
          <div className="chips">
            {VOWEL_OPTIONS.map((o) => (
              <button
                key={String(o.value)}
                className={`chip ${vowels === o.value ? "on" : ""}`}
                onClick={() => setVowels(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Vowels are A, E, I, O, U — “no vowels” words use Y instead (like NYMPH or CRYPT). Changing this starts a new
            word.
          </p>
        </div>
        <div className="card">
          <h3>Your stats</h3>
          <div className="stats">
            <div>
              <b>{stats.played}</b>
              <span>Played</span>
            </div>
            <div>
              <b>{stats.played ? Math.round((stats.won / stats.played) * 100) : 0}%</b>
              <span>Win rate</span>
            </div>
            <div>
              <b>{stats.best !== null ? formatTime(stats.best) : "—"}</b>
              <span>Best time</span>
            </div>
            <div>
              <b>{avg ? formatTime(avg) : "—"}</b>
              <span>Avg time</span>
            </div>
          </div>
          <div className="stack" style={{ gap: 4, marginTop: 14 }}>
            {stats.dist.map((n, i) => {
              const max = Math.max(1, ...stats.dist);
              return (
                <div key={i} className="rowflex" style={{ gap: 8, flexWrap: "nowrap" }}>
                  <span style={{ width: 12 }}>{i + 1}</span>
                  <div
                    style={{
                      background: n ? "var(--green)" : "var(--panel2)",
                      width: `${Math.max(8, (n / max) * 100)}%`,
                      borderRadius: 4,
                      padding: "2px 6px",
                      textAlign: "right",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {n}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <button
          className="btn ghost"
          onClick={() => {
            setName("");
            setN("");
          }}
        >
          Change name
        </button>
      </div>
    </div>
  );
}
