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
  const [tab, setTab] = useState<"login" | "signup" | "forgot">("login");
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ fullName: "", email: "", phone: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      if (tab === "forgot") {
        await api("/api/auth", { action: "forgot", email: f.email });
        setSent(true);
        return;
      }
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
      {tab === "forgot" ? (
        sent ? (
          <div className="banner">
            📧 If an account exists for <b>{f.email}</b>, we’ve emailed a link to reset your password. It expires in 1 hour.
            Check your spam folder if it doesn’t arrive within a few minutes.
          </div>
        ) : (
          <p className="muted small" style={{ marginTop: -6 }}>
            Enter the email you signed up with and we’ll send you a link to choose a new password.
          </p>
        )
      ) : (
      <p className="muted small" style={{ marginTop: -6 }}>
        An account is needed for H2H leagues so your results follow you between days and devices. Solo and group games
        don’t need one.
      </p>
      )}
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
      {tab !== "forgot" && (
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
        {tab === "login" && (
          <button
            type="button"
            className="linkbtn small"
            onClick={() => {
              setTab("forgot");
              setSent(false);
              setErr("");
            }}
          >
            Forgot password?
          </button>
        )}
      </div>
      )}
      {err && <div className="error">{err}</div>}
      {!(tab === "forgot" && sent) && (
        <button className="btn big" disabled={busy}>
          {busy ? "Please wait…" : tab === "signup" ? "Create account" : tab === "forgot" ? "Email me a reset link" : "Sign in"}
        </button>
      )}
      {tab === "forgot" && (
        <button type="button" className="linkbtn small" onClick={() => setTab("login")}>
          ← Back to sign in
        </button>
      )}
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
