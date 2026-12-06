"use client";
import { useEffect, useState } from "react";

type Def = { pos: string; text: string; example?: string };

export function Meaning({ word, autoOpen = false }: { word: string; autoOpen?: boolean }) {
  const [open, setOpen] = useState(autoOpen);
  const [loading, setLoading] = useState(false);
  const [defs, setDefs] = useState<Def[] | null>(null);
  const [phonetic, setPhonetic] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setOpen(autoOpen);
    setDefs(null);
    setFailed(false);
    setPhonetic("");
  }, [word, autoOpen]);

  useEffect(() => {
    if (!open || defs || failed) return;
    setLoading(true);
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: any[]) => {
        const out: Def[] = [];
        const ph = data.find((e) => e.phonetic)?.phonetic;
        if (ph) setPhonetic(ph);
        for (const entry of data) {
          for (const m of entry.meanings || [])
            for (const d of (m.definitions || []).slice(0, 2))
              if (out.length < 4) out.push({ pos: m.partOfSpeech, text: d.definition, example: d.example });
        }
        out.length ? setDefs(out) : setFailed(true);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [open, word, defs, failed]);

  if (!open)
    return (
      <button className="btn ghost" onClick={() => setOpen(true)}>
        📖 See meaning
      </button>
    );

  return (
    <div className="meaning">
      <div className="meaning-head spread">
        <span>
          <strong>{word.toUpperCase()}</strong> {phonetic && <span className="muted">{phonetic}</span>}
        </span>
        <button className="btn ghost sm" onClick={() => setOpen(false)}>
          Hide meaning ▴
        </button>
      </div>
      {loading && <p className="muted">Looking it up…</p>}
      {defs && (
        <ol>
          {defs.map((d, i) => (
            <li key={i}>
              <em>{d.pos}</em> — {d.text}
              {d.example && <div className="muted example">“{d.example}”</div>}
            </li>
          ))}
        </ol>
      )}
      {failed && (
        <p className="muted">
          No definition found in the free dictionary.{" "}
          <a href={`https://www.google.com/search?q=define+${word}`} target="_blank" rel="noreferrer">
            Search the web
          </a>
        </p>
      )}
    </div>
  );
}
