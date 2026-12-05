"use client";
import { useEffect } from "react";
import type { Tile } from "@/lib/words";

const ROWS = ["qwertyuiop", "asdfghjkl", "↵zxcvbnm⌫"];
const RANK: Record<Tile, number> = { absent: 1, present: 2, correct: 3 };

export function letterStates(guesses: string[], tiles: Tile[][]) {
  const out: Record<string, Tile> = {};
  guesses.forEach((g, r) =>
    [...g].forEach((ch, c) => {
      const t = tiles[r]?.[c];
      if (t && (!out[ch] || RANK[t] > RANK[out[ch]])) out[ch] = t;
    })
  );
  return out;
}

export function Keyboard({
  onKey,
  states,
  disabled,
}: {
  onKey: (k: string) => void;
  states: Record<string, Tile>;
  disabled?: boolean;
}) {
  useEffect(() => {
    if (disabled) return;
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.key === "Enter") onKey("enter");
      else if (e.key === "Backspace") onKey("back");
      else if (/^[a-zA-Z]$/.test(e.key)) onKey(e.key.toLowerCase());
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onKey, disabled]);

  return (
    <div className={`keyboard ${disabled ? "disabled" : ""}`}>
      {ROWS.map((row, i) => (
        <div className="krow" key={i}>
          {[...row].map((k) => {
            const key = k === "↵" ? "enter" : k === "⌫" ? "back" : k;
            return (
              <button
                key={k}
                type="button"
                className={`key ${key.length > 1 ? "wide" : ""} ${states[k] || ""}`}
                onClick={() => !disabled && onKey(key)}
                aria-label={key}
              >
                {k === "↵" ? "Enter" : k}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
