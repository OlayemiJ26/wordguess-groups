"use client";
import { useEffect, useRef, useState } from "react";
import type { Tile } from "@/lib/words";

/** Tile reveal timing: each tile starts 260ms after the previous and takes 620ms to flip. */
export const STAGGER_MS = 260;
export const FLIP_MS = 620;
export const REVEAL_MS = STAGGER_MS * 4 + FLIP_MS;

/**
 * How many guesses have finished their reveal animation.
 * Used to hold back keyboard colours and the result card until the tiles have flipped.
 */
export function useSettled(count: number) {
  const [settled, setSettled] = useState(count);
  const prev = useRef(count);
  useEffect(() => {
    // Only a single new guess animates; loading a page with existing guesses shows them straight away.
    if (count === prev.current + 1) {
      prev.current = count;
      const t = setTimeout(() => setSettled(count), REVEAL_MS);
      return () => clearTimeout(t);
    }
    prev.current = count;
    setSettled(count);
  }, [count]);
  return Math.min(settled, count);
}

export function Board({
  guesses,
  tiles,
  current,
  shake,
  rows = 6,
}: {
  guesses: string[];
  tiles: Tile[][];
  current: string;
  shake?: boolean;
  rows?: number;
}) {
  return (
    <div className="board" aria-label="Game board">
      {Array.from({ length: rows }, (_, r) => {
        const done = r < guesses.length;
        const isCurrent = r === guesses.length;
        const word = done ? guesses[r] : isCurrent ? current : "";
        return (
          <div key={r} className={`row ${isCurrent && shake ? "shake" : ""}`}>
            {Array.from({ length: 5 }, (_, c) => {
              const ch = word[c] || "";
              const state = done ? tiles[r]?.[c] : ch ? "filled" : "empty";
              return (
                <div
                  key={c}
                  className={`tile ${state}`}
                  style={done ? { animationDelay: `${c * STAGGER_MS}ms`, animationDuration: `${FLIP_MS}ms` } : undefined}
                >
                  {ch}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** Small, non-animated grid used in history views. */
export function MiniGrid({ guesses, tiles }: { guesses: string[]; tiles: Tile[][] }) {
  return (
    <div className="mini">
      {guesses.map((g, r) => (
        <div className="mrow" key={r}>
          {[...g].map((ch, c) => (
            <span key={c} className={`mt ${tiles[r]?.[c] ?? ""}`}>
              {ch}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
