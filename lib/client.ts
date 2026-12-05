"use client";

const safe = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};
export const storage = safe;

export const getName = () => safe.get("wr:name") || "";
export const setName = (n: string) => safe.set("wr:name", n.trim());

export function sessionId() {
  let id: string | null = null;
  try {
    id = sessionStorage.getItem("wr:session");
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem("wr:session", id);
    }
  } catch {}
  return id || "anon";
}

export async function api<T = any>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? { cache: "no-store" } : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong"), { data, status: res.status });
  return data as T;
}
