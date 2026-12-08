import { Redis } from "@upstash/redis";

/**
 * Tiny key-value layer. Uses Upstash Redis when its env vars are present
 * (Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN),
 * otherwise falls back to in-memory storage for local development.
 */
export interface Store {
  kind: "redis" | "memory";
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec?: number): Promise<void>;
  del(key: string): Promise<void>;
  setNX(key: string, value: string, ttlSec: number): Promise<boolean>;
  hset(key: string, field: string, value: string, ttlSec?: number): Promise<void>;
  hdel(key: string, field: string): Promise<void>;
  hget(key: string, field: string): Promise<string | null>;
  hgetall(key: string): Promise<Record<string, string>>;
  lpush(key: string, value: string): Promise<void>;
  /** All keys matching a glob pattern (e.g. "league:*"). */
  scan(match: string): Promise<string[]>;
}

/** Upstash returns HGETALL as a flat [field, value, ...] array when automaticDeserialization is off. */
export function normalizeHash(raw: unknown): Record<string, string> {
  if (!raw) return {};
  if (Array.isArray(raw)) {
    const out: Record<string, string> = {};
    for (let i = 0; i + 1 < raw.length; i += 2) out[String(raw[i])] = String(raw[i + 1]);
    return out;
  }
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).map(([f, v]) => [f, typeof v === "string" ? v : JSON.stringify(v)])
  );
}

/**
 * Finds the Upstash REST credentials. Vercel's integration names them KV_REST_API_URL / KV_REST_API_TOKEN,
 * Upstash's own uses UPSTASH_REDIS_REST_URL / _TOKEN, and either may have a custom prefix (e.g. STORAGE_KV_REST_API_URL).
 */
function findCreds() {
  const env = process.env;
  const pairs: [string, string][] = [
    ["KV_REST_API_URL", "KV_REST_API_TOKEN"],
    ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
  ];
  for (const [u, t] of pairs) if (env[u] && env[t]) return { url: env[u]!, token: env[t]!, via: u };
  for (const name of Object.keys(env)) {
    for (const [u, t] of pairs) {
      if (name.endsWith("_" + u)) {
        const prefix = name.slice(0, -u.length);
        const tok = env[prefix + t];
        if (env[name] && tok) return { url: env[name]!, token: tok, via: name };
      }
    }
  }
  return null;
}
const creds = findCreds();
const url = creds?.url;
const token = creds?.token;
export const credsSource = creds?.via ?? null;

function redisStore(): Store {
  const r = new Redis({ url: url!, token: token!, automaticDeserialization: false });
  return {
    kind: "redis",
    get: async (k) => ((await r.get<string>(k)) ?? null),
    set: async (k, v, ttl) => {
      if (ttl) await r.set(k, v, { ex: ttl });
      else await r.set(k, v);
    },
    del: async (k) => {
      await r.del(k);
    },
    setNX: async (k, v, ttl) => (await r.set(k, v, { ex: ttl, nx: true })) === "OK",
    hset: async (k, f, v, ttl) => {
      await r.hset(k, { [f]: v });
      if (ttl) await r.expire(k, ttl);
    },
    hdel: async (k, f) => {
      await r.hdel(k, f);
    },
    hget: async (k, f) => ((await r.hget<string>(k, f)) ?? null),
    hgetall: async (k) => normalizeHash(await r.hgetall(k)),
    scan: async (match) => {
      const keys: string[] = [];
      let cursor: string | number = 0;
      for (let i = 0; i < 200; i++) {
        const [next, batch] = (await r.scan(cursor, { match, count: 500 })) as [string | number, string[]];
        keys.push(...batch);
        cursor = next;
        if (String(cursor) === "0") break;
      }
      return [...new Set(keys)];
    },
    lpush: async (k, v) => {
      await r.lpush(k, v);
      await r.ltrim(k, 0, 9999);
    },
  };
}

type Mem = { kv: Map<string, string>; h: Map<string, Map<string, string>>; l: Map<string, string[]> };
function memoryStore(): Store {
  const g = globalThis as unknown as { __wr?: Mem };
  const m = (g.__wr ??= { kv: new Map(), h: new Map(), l: new Map() });
  return {
    kind: "memory",
    get: async (k) => m.kv.get(k) ?? null,
    set: async (k, v) => void m.kv.set(k, v),
    del: async (k) => void m.kv.delete(k),
    setNX: async (k, v) => {
      if (m.kv.has(k)) return false;
      m.kv.set(k, v);
      return true;
    },
    hset: async (k, f, v) => {
      if (!m.h.has(k)) m.h.set(k, new Map());
      m.h.get(k)!.set(f, v);
    },
    hdel: async (k, f) => void m.h.get(k)?.delete(f),
    hget: async (k, f) => m.h.get(k)?.get(f) ?? null,
    // Locally we mimic Upstash's flat-array reply so the same parsing path is exercised.
    hgetall: async (k) => normalizeHash([...(m.h.get(k) ?? [])].flat()),
    scan: async (match) => {
      const re = new RegExp("^" + match.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
      return [...m.kv.keys(), ...m.h.keys()].filter((k) => re.test(k));
    },
    lpush: async (k, v) => {
      if (!m.l.has(k)) m.l.set(k, []);
      m.l.get(k)!.unshift(v);
    },
  };
}

export const store: Store = url && token ? redisStore() : memoryStore();

/** On Vercel, in-memory storage doesn't survive between requests, so group mode needs Redis. */
export const groupModeAvailable = store.kind === "redis" || !process.env.VERCEL;
