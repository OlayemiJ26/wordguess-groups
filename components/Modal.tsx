"use client";
import { useEffect } from "react";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="spread" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function BreakdownLine({ b }: { b: { solve: number; speed: number; attempts: number; total: number } | null }) {
  if (!b) return null;
  return (
    <div className="bd">
      <span title="Solve bonus">✅ {b.solve}</span>
      <span title="Speed">⚡ {b.speed}</span>
      <span title="Attempts">🎯 {b.attempts}</span>
      <b>= {b.total}</b>
    </div>
  );
}
