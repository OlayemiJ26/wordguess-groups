"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getName, setName, storage } from "@/lib/client";
import { VOWEL_OPTIONS } from "@/lib/words";

export default function Host() {
  const router = useRouter();
  const [hostName, setHostName] = useState("");
  const [rounds, setRounds] = useState(5);
  const [minutes, setMinutes] = useState(10);
  const [vowels, setVowels] = useState<number | null>(null);
  const [mode, setMode] = useState<"together" | "pace">("together");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setHostName(getName()), []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const { pin, hostKey } = await api("/api/rooms", { hostName, rounds, timeLimit: minutes * 60, vowels, mode });
      storage.set(`wr:host:${pin}`, hostKey);
      if (hostName) setName(hostName);
      router.push(`/room/${pin}/host`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="card stack" style={{ maxWidth: 520, margin: "30px auto" }} onSubmit={create}>
      <h2>Host a group game</h2>
      <p className="muted" style={{ marginTop: -6 }}>
        Everyone gets the same words. Points for solving, speed and fewer guesses —{" "}
        <a href="/how-to-play#scoring" target="_blank">
          see scoring
        </a>
        . Want a head-to-head league instead? <a href="/league">Create a league</a>.
      </p>
      <div>
        <label htmlFor="hn">Host name</label>
        <input id="hn" maxLength={24} value={hostName} onChange={(e) => setHostName(e.target.value)} placeholder="e.g. Quiz Master" />
      </div>
      <div>
        <label>Game mode</label>
        <div className="vs">
          {(
            [
              ["together", "👥 Together", "Everyone plays the same word at the same time. The round ends when all players finish or time runs out, then you move everyone on."],
              ["pace", "🏃 Own pace", "Players move straight on to the next word when they finish. Each word has its own clock. No waiting for others."],
            ] as const
          ).map(([v, t, d]) => (
            <button
              type="button"
              key={v}
              className={`card choice ${mode === v ? "on" : ""}`}
              onClick={() => setMode(v)}
              style={{ textAlign: "left", cursor: "pointer", color: "inherit" }}
            >
              <b>{t}</b>
              <div className="muted small" style={{ marginTop: 4 }}>
                {d}
              </div>
            </button>
          ))}
        </div>
      </div>
      <div>
        <label>Number of words: {rounds}</label>
        <input type="range" min={1} max={20} value={rounds} onChange={(e) => setRounds(Number(e.target.value))} />
      </div>
      <div>
        <label htmlFor="tm">Time limit per word</label>
        <select id="tm" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((m) => (
            <option key={m} value={m}>
              {m} minute{m > 1 ? "s" : ""}
              {m === 10 ? " (maximum)" : ""}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label>Word type</label>
        <div className="chips">
          {VOWEL_OPTIONS.map((o) => (
            <button
              type="button"
              key={String(o.value)}
              className={`chip ${vowels === o.value ? "on" : ""}`}
              onClick={() => setVowels(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn big" disabled={busy}>
        {busy ? "Creating…" : "Create game & get PIN"}
      </button>
    </form>
  );
}
