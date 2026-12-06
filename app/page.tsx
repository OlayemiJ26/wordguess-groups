"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getName, setName } from "@/lib/client";

export default function Home() {
  const router = useRouter();
  const [name, setN] = useState("");
  const [pin, setPin] = useState("");
  useEffect(() => setN(getName()), []);

  const save = (n: string) => {
    setN(n);
    setName(n);
  };

  return (
    <div className="stack" style={{ gap: 24 }}>
      <section className="hero">
        <h1>Guess the word. Beat the clock.</h1>
        <p>
          Six tries to find the five-letter word. Play solo as a guest, or race your friends, class or team in a live
          group game with a PIN.
        </p>
      </section>

      <div className="card" style={{ maxWidth: 440, margin: "0 auto", width: "100%" }}>
        <label htmlFor="name">Your name (guest)</label>
        <input id="name" placeholder="e.g. Tolu" maxLength={20} value={name} onChange={(e) => save(e.target.value)} />
      </div>

      <div className="grid3">
        <div className="card mode">
          <div className="icon">🎯</div>
          <h2>Play solo</h2>
          <p>Endless words, timed. Pick how many vowels you want — even words with none.</p>
          <Link className="btn" href="/play">
            Start playing
          </Link>
        </div>

        <div className="card mode">
          <div className="icon">🔑</div>
          <h2>Join a game</h2>
          <p>Got a PIN from your host? Enter it here.</p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (pin.length === 6) router.push(`/join?pin=${pin}`);
            }}
          >
            <input
              className="pin"
              inputMode="numeric"
              placeholder="PIN"
              value={pin}
              maxLength={6}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
            <button className="btn pink" disabled={pin.length !== 6}>
              Enter
            </button>
          </form>
        </div>

        <div className="card mode">
          <div className="icon">🏆</div>
          <h2>Host a game</h2>
          <p>Play together or at your own pace. Share the PIN and watch the live leaderboard.</p>
          <Link className="btn ghost" href="/host">
            Create a game
          </Link>
        </div>

        <div className="card mode">
          <div className="icon">⚔️</div>
          <h2>H2H league</h2>
          <p>Home-and-away league, one on one. Win 3, draw 1. Play on the spot or one match a day.</p>
          <Link className="btn ghost" href="/league">
            Leagues
          </Link>
        </div>
      </div>
      <p className="center muted">
        New here? <Link href="/how-to-play">How to play</Link> · <Link href="/how-to-play#scoring">How scoring works</Link>
      </p>
    </div>
  );
}
