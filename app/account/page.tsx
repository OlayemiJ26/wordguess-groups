"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";
import { authChanged, useAuth } from "@/lib/useAuth";

function AccountInner() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const { user, reload } = useAuth();
  const [tab, setTab] = useState<"login" | "signup">("login");
  const [f, setF] = useState({ fullName: "", email: "", phone: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await api("/api/auth", { action: tab, ...f });
      authChanged();
      reload();
      if (next && next.startsWith("/")) router.push(next);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (user === undefined) return <p className="center muted">Loading…</p>;

  if (user)
    return (
      <div className="card stack" style={{ maxWidth: 460, margin: "30px auto" }}>
        <h2>Your account</h2>
        <div>
          <div className="muted small">Full name</div>
          <b>{user.fullName}</b>
        </div>
        <div>
          <div className="muted small">Email</div>
          {user.email}
        </div>
        <div>
          <div className="muted small">Phone</div>
          {user.phone}
        </div>
        <Link className="btn" href={next && next.startsWith("/") ? next : "/league"}>
          {next ? "Continue" : "My leagues"}
        </Link>
        <button
          className="btn ghost"
          onClick={async () => {
            await api("/api/auth", { action: "logout" });
            authChanged();
            reload();
          }}
        >
          Sign out
        </button>
      </div>
    );

  return (
    <form className="card stack" style={{ maxWidth: 460, margin: "30px auto" }} onSubmit={submit}>
      <div className="tabs">
        <button type="button" className={tab === "login" ? "on" : ""} onClick={() => setTab("login")}>
          Sign in
        </button>
        <button type="button" className={tab === "signup" ? "on" : ""} onClick={() => setTab("signup")}>
          Create account
        </button>
      </div>
      <p className="muted small" style={{ marginTop: -6 }}>
        An account is needed for H2H leagues so your results follow you between days and devices. Solo and group games
        don’t need one.
      </p>
      {tab === "signup" && (
        <>
          <div>
            <label htmlFor="fn">Full name</label>
            <input id="fn" required value={f.fullName} onChange={set("fullName")} autoComplete="name" placeholder="First and last name" />
          </div>
          <div>
            <label htmlFor="ph">Phone number</label>
            <input id="ph" required type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" placeholder="+2348012345678" />
          </div>
        </>
      )}
      <div>
        <label htmlFor="em">Email</label>
        <input id="em" required type="email" value={f.email} onChange={set("email")} autoComplete="email" />
      </div>
      <div>
        <label htmlFor="pw">Password</label>
        <input
          id="pw"
          required
          type="password"
          minLength={tab === "signup" ? 8 : undefined}
          value={f.password}
          onChange={set("password")}
          autoComplete={tab === "signup" ? "new-password" : "current-password"}
          placeholder={tab === "signup" ? "At least 8 characters" : ""}
        />
      </div>
      {err && <div className="error">{err}</div>}
      <button className="btn big" disabled={busy}>
        {busy ? "Please wait…" : tab === "signup" ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}

export default function Account() {
  return (
    <Suspense>
      <AccountInner />
    </Suspense>
  );
}
