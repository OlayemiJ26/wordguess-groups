"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "./client";

export type Me = { id: string; fullName: string; email: string; phone: string };

export function useAuth() {
  const [user, setUser] = useState<Me | null | undefined>(undefined);
  const reload = useCallback(() => {
    api<{ user: Me | null }>("/api/auth")
      .then((d) => setUser(d.user))
      .catch(() => setUser(null));
  }, []);
  useEffect(() => {
    reload();
    const h = () => reload();
    window.addEventListener("wr-auth", h);
    return () => window.removeEventListener("wr-auth", h);
  }, [reload]);
  return { user, reload };
}

export const authChanged = () => window.dispatchEvent(new Event("wr-auth"));
