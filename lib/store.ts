import { Redis } from "@upstash/redis";

/**
 * Tiny key-value layer. Uses Upstash Redis when its env vars are present
 * (Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN),
 * otherwise falls back to in-memory storage for local development.
 */
export interface Store {
  kind: "redis" | "memory";
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  setNX(key: string, value: string, ttlSec: number): Promise<boolean>;
  hset(key: string, field: string, value: string, ttlSec: number): Promise<void>;
  hget(key: string, field: string): Promise<string | null>;
  hgetall(key: string): Promise<Record<string, string>>;
  lpush(key: string, value: string): Promise<void>;
}

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

function redisStore(): Store {
  const r = new Redis({ url: url!, token: token!, automaticDeserialization: false });
  return {
    kind: "redis",
    get: async (k) => ((await r.get<string>(k)) ?? null),
    set: async (k, v, ttl) => {
      await r.set(k, v, { ex: ttl });
    },
    setNX: async (k, v, ttl) => (await r.set(k, v, { ex: ttl, nx: true })) === "OK",
    hset: async (k, f, v, ttl) => {
      await r.hset(k, { [f]: v });
      await r.expire(k, ttl);
    },
    hget: async (k, f) => ((await r.hget<string>(k, f)) ?? null),
    hgetall: async (k) => {
      // With automaticDeserialization off, Upstash returns HGETALL as a flat [field, value, ...] array.
      const raw = (await r.hgetall(k)) as unknown;
      if (!raw) return {};
      if (Array.isArray(raw)) {
        const out: Record<string, string> = {};
        for (let i = 0; i + 1 < raw.length; i += 2) out[String(raw[i])] = String(raw[i + 1]);
        return out;
      }
      return Object.fromEntries(
        Object.entries(raw as Record<string, unknown>).map(([f, v]) => [f, typeof v === "string" ? v : JSON.stringify(v)])
      );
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
    setNX: async (k, v) => {
      if (m.kv.has(k)) return false;
      m.kv.set(k, v);
      return true;
    },
    hset: async (k, f, v) => {
      if (!m.h.has(k)) m.h.set(k, new Map());
      m.h.get(k)!.set(f, v);
    },
    hget: async (k, f) => m.h.get(k)?.get(f) ?? null,
    hgetall: async (k) => Object.fromEntries(m.h.get(k) ?? []),
    lpush: async (k, v) => {
      if (!m.l.has(k)) m.l.set(k, []);
      m.l.get(k)!.unshift(v);
    },
  };
}

export const store: Store = url && token ? redisStore() : memoryStore();

/** On Vercel, in-memory storage doesn't survive between requests, so group mode needs Redis. */
export const groupModeAvailable = store.kind === "redis" || !process.env.VERCEL;
