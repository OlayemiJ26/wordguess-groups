"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";
import { deviceLeagues, DeviceLeague, rememberLeague } from "@/lib/leagueDevice";
import { getName } from "@/lib/client";
import { VOWEL_OPTIONS } from "@/lib/words";


export default function LeagueHub() {
  const router = useRouter();
  const [mine, setMine] = useState<DeviceLeague[]>([]);
  const [fullName, setFullName] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState<"live" | "daily">("live");
  const [minutes, setMinutes] = useState(10);
  const [vowels, setVowels] = useState<number | null>(null);
  const [play, setPlay] = useState(true);
  const [deadline, setDeadline] = useState<string>("none");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMine(deviceLeagues());
    const n = getName();
    if (n.includes(" ")) setFullName(n);
  }, []);

  const intro = (
    <section className="hero" style={{ paddingBottom: 6 }}>
      <h1>⚔️ Head-to-Head League</h1>
      <p>
        Everyone plays everyone else twice, home and away, like a football league. Each match is the same word for both
        players: higher score wins 3 points, a draw is 1 point each. Your word score counts as <b>goals for</b>, which
        decides ties.{" "}
        <Link href="/how-to-play#league">Full rules</Link>
      </p>
    </section>
  );

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const { code, name: lname } = await api<{ code: string; name: string }>("/api/leagues", { fullName, name, schedule, timeLimit: minutes * 60, vowels, play, deadlineDays: schedule === "daily" && deadline !== "none" ? Number(deadline) : null });
      rememberLeague(code, lname);
      router.push(`/league/${code}?welcome=1`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      {intro}
      <div className="grid2">
        <form className="card stack" onSubmit={create}>
          <h2>Create a league</h2>
          <div>
            <label htmlFor="fn">Your full name</label>
            <input id="fn" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="First and last name" autoComplete="name" />
          </div>
          <div>
            <label htmlFor="ln">League name</label>
            <input id="ln" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Office Word Cup" />
          </div>
          <div>
            <label>Schedule</label>
            <div className="vs">
              {(
                [
                  ["live", "⚡ On the spot", "Every match is open straight away. Play all your fixtures in one sitting."],
                  ["daily", "📅 Daily", "One matchday opens each day at midnight UK time. Each player plays one match a day."],
                ] as const
              ).map(([v, t, d]) => (
                <button
                  type="button"
                  key={v}
                  className={`card choice ${schedule === v ? "on" : ""}`}
                  onClick={() => setSchedule(v)}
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
          {schedule === "daily" && (
            <div>
              <label htmlFor="dl">Missed matches</label>
              <select id="dl" value={deadline} onChange={(e) => setDeadline(e.target.value)}>
                <option value="none">No deadline: players can catch up any time</option>
                <option value="0">Loss if not played on the day it opens</option>
                <option value="1">Loss if not played within 2 days</option>
                <option value="2">Loss if not played within 3 days</option>
                <option value="6">Loss if not played within a week</option>
              </select>
              <div className="muted small" style={{ marginTop: 4 }}>
                With a deadline, a player who doesn’t play in time forfeits: they lose, score 0, and their opponent gets the 3 points. If both miss it, both lose.
              </div>
            </div>
          )}
          <div>
            <label htmlFor="lt">Time limit per match</label>
            <select id="lt" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((m) => (
                <option key={m} value={m}>
                  {m} minute{m > 1 ? "s" : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Word type</label>
            <div className="chips">
              {VOWEL_OPTIONS.map((o) => (
                <button type="button" key={String(o.value)} className={`chip ${vowels === o.value ? "on" : ""}`} onClick={() => setVowels(o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <label className="rowflex" style={{ color: "var(--text)", fontWeight: 600 }}>
            <input type="checkbox" checked={play} onChange={(e) => setPlay(e.target.checked)} style={{ width: 18, height: 18 }} /> I’ll play in
            this league too
          </label>
          {err && <div className="error">{err}</div>}
          <button className="btn big" disabled={busy}>
            {busy ? "Creating…" : "Create league"}
          </button>
          <p className="muted small" style={{ margin: 0 }}>
            You need at least 4 players to start. You’ll get a league code to share, plus your own PIN to sign back in later.
          </p>
        </form>

        <div className="stack">
          <form
            className="card stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim().length === 6) router.push(`/league/${code.trim().toUpperCase()}`);
            }}
          >
            <h2>Join a league</h2>
            <input className="pin" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="CODE" />
            <button className="btn pink" disabled={code.length !== 6}>
              Find league
            </button>
          </form>
          <div className="card">
            <h3>Your leagues on this device</h3>
            {mine.length === 0 ? (
              <p className="muted">None yet. Leagues you create or join appear here.</p>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                {mine.map((l) => (
                  <Link key={l.code} href={`/league/${l.code}`} className="progress-row" style={{ textDecoration: "none", color: "inherit" }}>
                    <span className="nm">{l.name}</span>
                    <span className="badge">{l.code}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
