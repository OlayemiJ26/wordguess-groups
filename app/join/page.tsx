"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, getName, setName, storage } from "@/lib/client";

function JoinForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [pin, setPin] = useState(params.get("pin") || "");
  const [name, setN] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const linkPin = (params.get("pin") || "").replace(/\D/g, "").slice(0, 6);
  useEffect(() => setN(getName()), []);
  useEffect(() => {
    if (linkPin) setPin(linkPin);
  }, [linkPin]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const existing = storage.get(`wr:pid:${pin}`);
      if (existing) {
        // Rejoin if we're already in this game
        const s = await api(`/api/rooms/${pin}?pid=${existing}`);
        if (s.me) return router.push(`/room/${pin}`);
      }
      const { pid } = await api(`/api/rooms/${pin}`, { action: "join", name });
      storage.set(`wr:pid:${pin}`, pid);
      setName(name);
      router.push(`/room/${pin}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="card stack" style={{ maxWidth: 420, margin: "40px auto" }} onSubmit={submit}>
      <h2 className="center">Join a game</h2>
      {linkPin && <p className="center muted" style={{ marginTop: -6 }}>You’ve been invited to game {linkPin}. Just enter your name.</p>}
      <label htmlFor="pin">Game PIN</label>
      <input
        id="pin"
        className="pin"
        inputMode="numeric"
        maxLength={6}
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        placeholder="000000"
      />
      <label htmlFor="nm">Your name</label>
      <input id="nm" autoFocus={!!linkPin} maxLength={20} value={name} onChange={(e) => setN(e.target.value)} placeholder="Nickname" />
      {err && <div className="error">{err}</div>}
      <button className="btn pink big" disabled={busy || pin.length !== 6 || !name.trim()}>
        {busy ? "Joining…" : "Join"}
      </button>
    </form>
  );
}

export default function Join() {
  return (
    <Suspense>
      <JoinForm />
    </Suspense>
  );
}
