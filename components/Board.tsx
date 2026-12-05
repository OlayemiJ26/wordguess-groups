"use client";
import type { Tile } from "@/lib/words";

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
                  style={done ? { animationDelay: `${c * 90}ms` } : undefined}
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
