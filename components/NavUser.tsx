"use client";
import Link from "next/link";
import { useAuth } from "@/lib/useAuth";

export function NavUser() {
  const { user } = useAuth();
  if (user === undefined) return <span style={{ width: 60 }} />;
  return (
    <Link href="/account" className="navuser">
      {user ? `👤 ${user.fullName.split(" ")[0]}` : "Sign in"}
    </Link>
  );
}
