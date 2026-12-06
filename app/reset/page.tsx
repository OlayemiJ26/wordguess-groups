"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";
import { authChanged } from "@/lib/useAuth";

function ResetInner() {
  const router = useRouter();
  const token = useSearchParams().get("token") || "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (!token)
    return (
      <div className="card center stack" style={{ maxWidth: 440, margin: "40px auto" }}>
        <h2>This reset link is incomplete</h2>
        <Link className="btn" href="/account">
          Request a new link
        </Link>
      </div>
    );

  return (
    <form
      className="card stack"
      style={{ maxWidth: 440, margin: "40px auto" }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (pw !== pw2) return setErr("The two passwords don’t match");
        setBusy(true);
        setErr("");
        try {
          await api("/api/auth", { action: "reset", token, password: pw });
          authChanged();
          router.push("/league");
        } catch (e) {
          setErr((e as Error).message);
          setBusy(false);
        }
      }}
    >
      <h2>Choose a new password</h2>
      <div>
        <label htmlFor="p1">New password</label>
        <input id="p1" type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" />
      </div>
      <div>
        <label htmlFor="p2">Repeat new password</label>
        <input id="p2" type="password" minLength={8} required value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
      </div>
      {err && (
        <div className="error">
          {err} {err.includes("expired") && <Link href="/account">Request a new link</Link>}
        </div>
      )}
      <button className="btn big" disabled={busy}>
        {busy ? "Saving…" : "Save and sign in"}
      </button>
    </form>
  );
}

export default function Reset() {
  return (
    <Suspense>
      <ResetInner />
    </Suspense>
  );
}
