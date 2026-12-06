"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";

/** Personal sign-in link: signs this device in as the player, then opens the league. */
export default function PersonalLink() {
  const { code, key } = useParams<{ code: string; key: string }>();
  const router = useRouter();
  const [err, setErr] = useState("");
  useEffect(() => {
    api(`/api/leagues/${code}`, { action: "link", key })
      .then(() => router.replace(`/league/${code}`))
      .catch((e) => setErr(e.message));
  }, [code, key, router]);
  return err ? (
    <div className="card center stack" style={{ maxWidth: 440, margin: "40px auto" }}>
      <h2>{err}</h2>
      <Link className="btn" href={`/league/${code}`}>
        Sign in with your name and PIN
      </Link>
    </div>
  ) : (
    <p className="center muted">Signing you in…</p>
  );
}
