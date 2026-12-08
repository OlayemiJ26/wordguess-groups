"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { api, getName, setName } from "@/lib/client";
import { rememberLeague } from "@/lib/leagueDevice";
import { formatTime, Tile, VOWEL_OPTIONS } from "@/lib/words";
import { MiniGrid } from "@/components/Board";
import { BreakdownLine, Modal } from "@/components/Modal";
import { medal } from "@/components/Leaderboard";
import { NotifyButton } from "@/components/NotifyButton";

type TRow = {
  uid: string;
  name: string;
  P: number;
  W: number;
  D: number;
  L: number;
  GF: number;
  GA: number;
  GD: number;
  Pts: number;
  solved: number;
  solvePts: number;
  speedPts: number;
  attemptPts: number;
  timeMs: number;
  form: ("W" | "D" | "L")[];
};
type Fx = {
  id: string;
  md: number;
  home: string;
  away: string;
  homeName: string;
  awayName: string;
  unlocked: boolean;
  homeDone: boolean;
  awayDone: boolean;
  complete: boolean;
  outcome: "home" | "away" | "draw" | "bothLose" | null;
  homeForfeit: boolean;
  awayForfeit: boolean;
  deadline: string | null;
  homePts: number | null;
  awayPts: number | null;
  mine: "home" | "away" | null;
};
type LeagueState = {
  code: string;
  name: string;
  ownerName: string;
  isOwner: boolean;
  isPlayer: boolean;
  myId: string;
  schedule: "live" | "daily";
  timeLimit: number;
  vowels: number | null;
  status: "open" | "active" | "finished";
  endedEarly: boolean;
  minPlayers: number;
  dayIndex: number;
  deadlineDays: number | null;
  today: string;
  matchdays: number;
  players: { uid: string; name: string }[];
  me: null | { uid: string; name: string; pin: string; key: string; playing: boolean };
  memberNames: string[];
  playerCount: number;
  pins: { uid: string; name: string; pin: string }[] | null;
  table: TRow[];
  fixtures: Fx[];
};

export default function LeaguePageWrap() {
  return (
    <Suspense>
      <LeaguePage />
    </Suspense>
  );
}

function LeaguePage() {
  const { code } = useParams<{ code: string }>();
  const welcomeParam = useSearchParams().get("welcome") === "1";
  const [showAccess, setShowAccess] = useState(false);
  const [justJoined, setJustJoined] = useState(false);
  const [s, setS] = useState<LeagueState | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"table" | "mine" | "fixtures">("table");
  const [detailed, setDetailed] = useState(false);
  const [target, setTarget] = useState<TRow | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    api<LeagueState>(`/api/leagues/${code}`)
      .then((d) => {
        setS(d);
        setErr("");
      })
      .catch((e) => setErr(e.message));
  }, [code]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (welcomeParam) setShowAccess(true);
  }, [welcomeParam]);
  useEffect(() => {
    if (s?.me) rememberLeague(s.code, s.name);
  }, [s?.me, s?.code, s?.name]);

  const act = async (action: string, extra: object = {}, confirmMsg?: string) => {
    if (confirmMsg && !confirm(confirmMsg)) return;
    setBusy(true);
    try {
      await api(`/api/leagues/${code}`, { action, ...extra });
      load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (err && !s)
    return (
      <div className="card center stack" style={{ maxWidth: 440, margin: "40px auto" }}>
        <h2>{err}</h2>
        <Link className="btn" href="/league">
          Back to leagues
        </Link>
      </div>
    );
  if (!s) return <p className="center muted">Loading…</p>;
  if (!s.me)
    return (
      <Gate
        s={s}
        onDone={(justJoined) => {
          load();
          if (justJoined) {
            setJustJoined(true);
            setShowAccess(true);
          }
        }}
      />
    );

  const link = typeof window !== "undefined" ? `${window.location.origin}/league/${s.code}` : "";
  const vowelLabel = VOWEL_OPTIONS.find((o) => o.value === s.vowels)?.label ?? "Any";
  const myFixtures = s.fixtures.filter((f) => f.mine).sort((a, b) => a.md - b.md);
  const opensIn = (md: number) => md - 1 - s.dayIndex;
  const nextToPlay = myFixtures.find((f) => f.unlocked && !(f.mine === "home" ? f.homeDone : f.awayDone));
  const leader = s.table[0];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="spread">
        <div>
          <h1 style={{ margin: 0 }}>{s.name}</h1>
          <div className="muted small">
            Organised by {s.ownerName} · {s.schedule === "daily" ? "📅 Daily: one matchday a day" : "⚡ On the spot"} ·{" "}
            {s.timeLimit / 60} min per match · words: {vowelLabel}
            {s.schedule === "daily" &&
              (s.deadlineDays === null
                ? " · no deadline"
                : ` · ⏰ play ${s.deadlineDays === 0 ? "on the day" : `within ${s.deadlineDays + 1} days`} or lose`)}{" "}
            · code <b>{s.code}</b>
          </div>
        </div>
        <div className="rowflex">
          <button
            className="btn ghost"
            onClick={() => {
              navigator.clipboard?.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied ✓" : "Copy invite link"}
          </button>
          <button className="btn ghost" onClick={() => setShowAccess(true)}>
            🔑 {s.me.name.split(" ")[0]}
          </button>
          {s.isPlayer && s.status !== "finished" && <NotifyButton scope={{ kind: "league", code: s.code }} compact />}
        </div>
      </div>

      {s.status === "open" && (
        <div className="card stack">
          <h3>
            Waiting to start · {s.players.length} player{s.players.length === 1 ? "" : "s"} (need {s.minPlayers}+)
          </h3>
          <div className="players">
            {s.players.map((p) => (
              <span className="p" key={p.uid}>
                {p.name}
                {s.isOwner && p.uid !== s.myId && (
                  <button className="btn ghost sm" style={{ marginLeft: 6, padding: "0 6px" }} onClick={() => act("remove", { uid: p.uid }, `Remove ${p.name}?`)}>
                    ✕
                  </button>
                )}
              </span>
            ))}
          </div>
          {s.isOwner ? (
            <button className="btn green big" disabled={busy || s.players.length < s.minPlayers} onClick={() => act("start", {}, "Start the league? Nobody else can join after this.")}>
              Start league ▶
            </button>
          ) : (
            s.isPlayer && <p className="muted">You’re in! The organiser will start the league once everyone has joined. Share the invite link to bring more players in.</p>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            With {Math.max(s.players.length, s.minPlayers)} players there will be{" "}
            {2 * (Math.max(s.players.length, s.minPlayers) - 1 + (Math.max(s.players.length, s.minPlayers) % 2))} matchdays, and each player plays{" "}
            {2 * (Math.max(s.players.length, s.minPlayers) - 1)} matches (each opponent home and away).
          </p>
        </div>
      )}

      {s.status !== "open" && (
        <>
          {s.status === "finished" && s.isOwner && s.fixtures.some((f) => !f.complete) && (
            <div className="banner spread">
              <span>
                You ended this league{s.fixtures.some((f) => f.complete) ? " before every match was played" : " before any matches were played"}. Reopen it to let
                everyone carry on. Results so far are kept.
              </span>
              <button className="btn green" disabled={busy} onClick={() => act("reopen")}>
                Reopen league ▶
              </button>
            </div>
          )}
          {s.status === "finished" && !s.isOwner && s.fixtures.some((f) => !f.complete) && (
            <div className="banner">
              The organiser, {s.ownerName}, has ended this league, so matches can’t be played. Ask them to open the league and tap{" "}
              <b>Reopen league</b> if that was a mistake.
            </div>
          )}
          {s.status === "finished" && leader && s.fixtures.some((f) => f.complete) && (
            <div className="pinbox">
              <div className="label">🏆 Champion</div>
              <div className="pinnum" style={{ fontSize: "clamp(30px,6vw,52px)", letterSpacing: 0 }}>
                {leader.name}
              </div>
              <div>
                {leader.Pts} pts · {leader.GF} goals for
              </div>
            </div>
          )}
          {s.status === "active" && s.isPlayer && (
            <div className="banner spread">
              <span>
                {s.schedule === "daily" ? `Matchday ${Math.min(s.dayIndex + 1, s.matchdays)} of ${s.matchdays} is open today. ` : ""}
                {nextToPlay
                  ? `Next up: matchday ${nextToPlay.md} vs ${nextToPlay.mine === "home" ? nextToPlay.awayName : nextToPlay.homeName}.`
                  : myFixtures.every((f) => (f.mine === "home" ? f.homeDone : f.awayDone))
                    ? "You’ve played all your matches."
                    : "No match open for you right now. Come back tomorrow!"}
              </span>
              {nextToPlay && (
                <Link className="btn green" href={`/league/${s.code}/match/${nextToPlay.id}`}>
                  Play now ▶
                </Link>
              )}
            </div>
          )}

          <div className="tabs">
            <button className={tab === "table" ? "on" : ""} onClick={() => setTab("table")}>
              Table
            </button>
            {s.isPlayer && (
              <button className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")}>
                My matches
              </button>
            )}
            <button className={tab === "fixtures" ? "on" : ""} onClick={() => setTab("fixtures")}>
              All fixtures
            </button>
          </div>

          {tab === "table" && (
            <div className="card lb">
              <div className="spread" style={{ marginBottom: 6 }}>
                <div className="chips">
                  <button className={`chip ${!detailed ? "on" : ""}`} onClick={() => setDetailed(false)}>
                    Summary
                  </button>
                  <button className={`chip ${detailed ? "on" : ""}`} onClick={() => setDetailed(true)}>
                    Detailed
                  </button>
                </div>
                <Link href="/how-to-play#league" className="muted small" target="_blank">
                  How the table works
                </Link>
              </div>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Player</th>
                      <th className="num">P</th>
                      <th className="num">W</th>
                      <th className="num">D</th>
                      <th className="num">L</th>
                      <th className="num" title="Goals for: total word points scored">GF</th>
                      {detailed && (
                        <>
                          <th className="num">GA</th>
                          <th className="num">GD</th>
                          <th className="num">Solved</th>
                          <th className="num">✅ Solve</th>
                          <th className="num">⚡ Speed</th>
                          <th className="num">🎯 Tries</th>
                          <th className="num">Avg time</th>
                          <th>Form</th>
                        </>
                      )}
                      <th className="num">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.table.map((r, i) => (
                      <tr key={r.uid} className={`click ${r.uid === s.myId ? "me" : ""}`} onClick={() => setTarget(r)}>
                        <td>{medal(i, r.Pts)}</td>
                        <td>
                          {r.name} <span className="muted small">›</span>
                        </td>
                        <td className="num">{r.P}</td>
                        <td className="num">{r.W}</td>
                        <td className="num">{r.D}</td>
                        <td className="num">{r.L}</td>
                        <td className="num">{r.GF}</td>
                        {detailed && (
                          <>
                            <td className="num">{r.GA}</td>
                            <td className="num">{r.GD > 0 ? `+${r.GD}` : r.GD}</td>
                            <td className="num">{r.solved}</td>
                            <td className="num">{r.solvePts}</td>
                            <td className="num">{r.speedPts}</td>
                            <td className="num">{r.attemptPts}</td>
                            <td className="num">{r.solved ? formatTime(r.timeMs / r.solved) : "—"}</td>
                            <td>
                              <span className="form">
                                {r.form.map((x, j) => (
                                  <i key={j} className={x}>
                                    {x}
                                  </i>
                                ))}
                              </span>
                            </td>
                          </>
                        )}
                        <td className="num strong">{r.Pts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted small" style={{ margin: "8px 0 0" }}>
                Win 3 · Draw 1 · Loss 0. Ties on points are split by GF (total word points). Tap a player to see their matches and words.
              </p>
            </div>
          )}

          {tab === "mine" && (
            <div className="card">
              {myFixtures.map((f) => {
                const mineDone = f.mine === "home" ? f.homeDone : f.awayDone;
                const days = opensIn(f.md);
                return (
                  <FixtureRow key={f.id} f={f} code={s.code}>
                    {mineDone ? (
                      <Link className="btn ghost sm" href={`/league/${s.code}/match/${f.id}`}>
                        View
                      </Link>
                    ) : f.unlocked && s.status === "active" ? (
                      <span className="rowflex" style={{ gap: 6, flexWrap: "nowrap" }}>
                        {f.deadline && (
                          <span className={`badge ${f.deadline === s.today ? "warn" : ""}`}>
                            {f.deadline === s.today ? "last day!" : `by ${fmtDate(f.deadline)}`}
                          </span>
                        )}
                        <Link className="btn green sm" href={`/league/${s.code}/match/${f.id}`}>
                          Play ▶
                        </Link>
                      </span>
                    ) : (
                      <span className="badge">{s.status === "finished" ? "not played" : days === 1 ? "opens tomorrow" : `opens in ${days} days`}</span>
                    )}
                  </FixtureRow>
                );
              })}
            </div>
          )}

          {tab === "fixtures" && (
            <div className="stack">
              {Array.from({ length: s.matchdays }, (_, i) => i + 1).map((md) => {
                const list = s.fixtures.filter((f) => f.md === md);
                return (
                  <div className="card" key={md}>
                    <h3>
                      Matchday {md} {md === s.matchdays / 2 + 1 && <span className="badge">2nd leg starts</span>}{" "}
                      {s.schedule === "daily" && s.status === "active" && opensIn(md) > 0 && (
                        <span className="badge">opens in {opensIn(md)} day{opensIn(md) === 1 ? "" : "s"}</span>
                      )}
                    </h3>
                    {list.map((f) => (
                      <FixtureRow key={f.id} f={f} code={s.code}>
                        {f.complete || f.mine ? (
                          <Link className="btn ghost sm" href={`/league/${s.code}/match/${f.id}`}>
                            {f.mine && f.unlocked && !(f.mine === "home" ? f.homeDone : f.awayDone) && s.status === "active" ? "Play ▶" : "View"}
                          </Link>
                        ) : (
                          <span />
                        )}
                      </FixtureRow>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {s.isOwner && s.status === "active" && (
        <details className="hist" style={{ marginTop: 20 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>Organiser controls</summary>
          <p className="muted small">
            Ending the league stops all play and makes the table final. You can reopen it afterwards if you change your mind.
          </p>
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => {
              const typed = prompt(`To end "${s.name}" for everyone, type END below.`);
              if (typed?.trim().toUpperCase() === "END") act("end");
            }}
          >
            End league for everyone
          </button>
        </details>
      )}
      {showAccess && <AccessModal s={s} welcome={welcomeParam || justJoined} onClose={() => setShowAccess(false)} onSignOut={load} />}
      {target && <LeaguePlayer code={s.code} row={target} onClose={() => setTarget(null)} />}
    </div>
  );
}

const fmtDate = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function FixtureRow({ f, children }: { f: Fx; code: string; children: React.ReactNode }) {
  const score = (pts: number | null, done: boolean, ff: boolean) => (ff ? "FF" : pts !== null ? pts : done ? "✓" : "–");
  return (
    <div className={`fixture ${f.mine ? "mine" : ""}`}>
      <span className="h">{f.homeName}</span>
      <span className="score" title={f.complete ? "Final" : "In progress"}>
        {score(f.homePts, f.homeDone, f.homeForfeit)} : {score(f.awayPts, f.awayDone, f.awayForfeit)}
      </span>
      <span className="a">
        {f.awayName} <span className="muted small">· MD{f.md}</span>
      </span>
      {children}
    </div>
  );
}

type PItem = {
  fid: string;
  md: number;
  opponent: string;
  complete: boolean;
  myPts: number | null;
  oppPts: number | null;
  word: string | null;
  hidden: boolean;
  guesses: string[];
  tiles: Tile[][];
  solved: boolean;
  timeMs: number | null;
  breakdown: { solve: number; speed: number; attempts: number; total: number } | null;
};

function LeaguePlayer({ code, row, onClose }: { code: string; row: TRow; onClose: () => void }) {
  const [items, setItems] = useState<PItem[] | null>(null);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState<string>("all");
  useEffect(() => {
    api<{ items: PItem[] }>(`/api/leagues/${code}/player/${row.uid}`)
      .then((d) => setItems(d.items))
      .catch((e) => setErr(e.message));
  }, [code, row.uid]);
  const shown = items?.filter((i) => pick === "all" || i.fid === pick) ?? [];
  return (
    <Modal title={`${row.name} · ${row.Pts} pts · ${row.W}W ${row.D}D ${row.L}L`} onClose={onClose}>
      {err && <p className="error">{err}</p>}
      {items === null && !err && <p className="muted">Loading…</p>}
      {items && items.length === 0 && <p className="muted">No matches played yet.</p>}
      {items && items.length > 1 && (
        <div className="chips" style={{ marginBottom: 10 }}>
          <button className={`chip ${pick === "all" ? "on" : ""}`} onClick={() => setPick("all")}>
            All
          </button>
          {items.map((i) => (
            <button key={i.fid} className={`chip ${pick === i.fid ? "on" : ""}`} onClick={() => setPick(i.fid)}>
              MD{i.md} v {i.opponent.split(" ")[0]}
            </button>
          ))}
        </div>
      )}
      <div className="stack">
        {shown.map((i) => {
          const res = i.oppPts === null || i.myPts === null ? null : i.myPts > i.oppPts ? "W" : i.myPts === i.oppPts ? "D" : "L";
          return (
            <div key={i.fid} className="hist">
              <div className="spread">
                <b>
                  MD{i.md} v {i.opponent}
                  {i.word ? ` — ${i.word.toUpperCase()}` : ""}
                </b>
                <span className="small">
                  {res && <span className={`form`}><i className={res}>{res}</i></span>} {i.myPts ?? "?"}
                  {i.oppPts !== null ? ` : ${i.oppPts}` : " (waiting for opponent)"}
                </span>
              </div>
              {i.hidden ? (
                <p className="muted small">🔒 Guesses are hidden until the opponent has played this match.</p>
              ) : (
                <MiniGrid guesses={i.guesses} tiles={i.tiles} />
              )}
              <div className="small muted">{i.solved ? `✅ solved in ${formatTime(i.timeMs ?? 0)}` : "❌ not solved"}</div>
              <BreakdownLine b={i.breakdown} />
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

/** Not signed in to this league on this device: join with your full name (the main path), or sign back in with name + PIN. */
function Gate({ s, onDone }: { s: LeagueState; onDone: (justJoined: boolean) => void }) {
  const open = s.status === "open";
  const [mode, setMode] = useState<"join" | "signin">(open ? "join" : "signin");
  const [fullName, setFullName] = useState("");
  const [who, setWho] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const n = getName();
    if (n.trim().includes(" ")) setFullName(n);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      if (mode === "join") {
        await api(`/api/leagues/${s.code}`, { action: "join", fullName });
        setName(fullName);
      } else {
        await api(`/api/leagues/${s.code}`, { action: "signin", name: who, pin });
      }
      rememberLeague(s.code, s.name);
      onDone(mode === "join");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const meta = (
    <div className="muted small center">
      {s.schedule === "daily" ? "📅 One match a day" : "⚡ Play on the spot"} · {s.timeLimit / 60} min per match · organised by{" "}
      {s.ownerName}
    </div>
  );

  return (
    <form className="card stack" style={{ maxWidth: 460, margin: "24px auto" }} onSubmit={submit}>
      <div className="center">
        <div style={{ fontSize: 40 }}>⚔️</div>
        <div className="muted small">You’re invited to</div>
        <h1 style={{ margin: "2px 0 6px" }}>{s.name}</h1>
        {meta}
      </div>

      {mode === "join" ? (
        <>
          <div>
            <label htmlFor="jn">Enter your full name to join</label>
            <input
              id="jn"
              required
              autoFocus
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="First and last name"
              autoComplete="name"
              enterKeyHint="go"
              style={{ fontSize: 18 }}
            />
          </div>
          {err && <div className="error">{err}</div>}
          <button className="btn pink big" disabled={busy || fullName.trim().split(/\s+/).length < 2}>
            {busy ? "Joining…" : "Join league ▶"}
          </button>
          <p className="muted small center" style={{ margin: 0 }}>
            {s.playerCount} player{s.playerCount === 1 ? "" : "s"} in so far. You’ll get a 4-digit PIN to sign in on other devices.
          </p>
          {s.memberNames.length > 0 && (
            <button type="button" className="linkbtn small center" onClick={() => { setMode("signin"); setErr(""); }}>
              Already joined? Sign in with your PIN
            </button>
          )}
        </>
      ) : (
        <>
          {!open && <div className="banner small">This league has already started. Players sign in with their name and PIN.</div>}
          <div>
            <label htmlFor="who">Your name</label>
            <select id="who" required value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Choose your name…</option>
              {s.memberNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pin">Your 4-digit PIN</label>
            <input id="pin" className="pin" inputMode="numeric" maxLength={4} required value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="••••" />
          </div>
          {err && <div className="error">{err}</div>}
          <button className="btn big" disabled={busy || !who || pin.length !== 4}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <p className="muted small center" style={{ margin: 0 }}>
            Forgotten your PIN? Ask the organiser, {s.ownerName}. They can look it up.
          </p>
          {open && (
            <button type="button" className="linkbtn small center" onClick={() => { setMode("join"); setErr(""); }}>
              ← New here? Join with your name
            </button>
          )}
        </>
      )}
    </form>
  );
}

/** Your PIN and personal link, plus (for the organiser) everyone's PINs. */
function AccessModal({ s, welcome, onClose, onSignOut }: { s: LeagueState; welcome: boolean; onClose: () => void; onSignOut: () => void }) {
  const [copied, setCopied] = useState("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const personal = `${origin}/league/${s.code}/me/${s.me!.key}`;
  const invite = `${origin}/league/${s.code}`;
  const copy = (what: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(""), 1500);
  };
  return (
    <Modal title={welcome ? "🎉 You’re in! Save your access details" : "🔑 Your access"} onClose={onClose}>
      <div className="stack">
        <div className="banner">
          <div className="muted small">Signed in as</div>
          <b>{s.me!.name}</b>
          <div className="spread" style={{ marginTop: 10 }}>
            <div>
              <div className="muted small">League code</div>
              <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 3 }}>{s.code}</div>
            </div>
            <div>
              <div className="muted small">Your PIN</div>
              <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 6 }}>{s.me!.pin}</div>
            </div>
          </div>
        </div>
        {s.me!.playing && s.status !== "finished" && (
          <div className="hist stack" style={{ gap: 6 }}>
            <b>Never miss your turn</b>
            <span className="muted small">Get a notification when your opponent has played, when results are in and when a new matchday opens.</span>
            <div>
              <NotifyButton scope={{ kind: "league", code: s.code }} />
            </div>
          </div>
        )}
        <p className="small" style={{ margin: 0 }}>
          This device will remember you. To play on another phone or computer, open the league and sign in with your name and
          PIN, or use your personal link below. <b>Don’t share your personal link or PIN.</b> Anyone with them can play as you.
        </p>
        <div className="rowflex">
          <button className="btn" onClick={() => copy("personal", personal)}>
            {copied === "personal" ? "Copied ✓" : "Copy my personal link"}
          </button>
          <button
            className="btn ghost"
            onClick={() => copy("details", `${s.name}\nLeague code: ${s.code}\nName: ${s.me!.name}\nPIN: ${s.me!.pin}\nMy link: ${personal}`)}
          >
            {copied === "details" ? "Copied ✓" : "Copy all details"}
          </button>
        </div>
        <div className="hist">
          <div className="muted small">Invite others with the league link (no PIN needed to join):</div>
          <div className="spread">
            <code className="small">{invite}</code>
            <button className="btn ghost sm" onClick={() => copy("invite", invite)}>
              {copied === "invite" ? "Copied ✓" : "Copy"}
            </button>
          </div>
        </div>
        {s.pins && (
          <details className="hist">
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>Organiser: everyone’s PINs</summary>
            <p className="muted small">Give a player their PIN if they’ve lost it. Only you can see this.</p>
            {s.pins.map((p) => (
              <div className="spread small" key={p.uid} style={{ padding: "4px 0", borderBottom: "1px solid var(--line)" }}>
                <span>{p.name}</span>
                <b style={{ letterSpacing: 3 }}>{p.pin}</b>
              </div>
            ))}
          </details>
        )}
        <button
          className="btn ghost sm"
          onClick={async () => {
            if (!confirm("Sign out of this league on this device? You’ll need your name and PIN to get back in.")) return;
            await api(`/api/leagues/${s.code}`, { action: "signout" });
            onClose();
            onSignOut();
          }}
        >
          Sign out on this device
        </button>
      </div>
    </Modal>
  );
}
