import webpush, { PushSubscription } from "web-push";
import { createHash } from "crypto";
import { store } from "./store";

/**
 * Web push notifications.
 *
 * Keys: uses VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set, otherwise generates a key pair once and keeps it
 * in the database, so there's nothing to configure.
 *
 * Subscriptions are stored per game:
 *   push:room:<pin>      field = player id       → JSON list of subscriptions (one per device)
 *   push:league:<code>   field = member id       → JSON list of subscriptions
 */
type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

export async function vapidKeys(): Promise<Keys> {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return cached;
  }
  const existing = await store.get("push:vapid");
  if (existing) return (cached = JSON.parse(existing));
  const fresh = webpush.generateVAPIDKeys();
  await store.setNX("push:vapid", JSON.stringify(fresh), 60 * 60 * 24 * 365 * 20);
  // another request may have won the race; always use what's stored
  cached = JSON.parse((await store.get("push:vapid"))!);
  return cached!;
}

export type Scope = { kind: "room"; id: string } | { kind: "league"; id: string };
const keyOf = (s: Scope) => `push:${s.kind}:${s.id}`;
const ttlOf = (s: Scope) => (s.kind === "room" ? 60 * 60 * 24 : undefined);
const endpointId = (e: string) => createHash("sha1").update(e).digest("hex").slice(0, 12);

export function validSubscription(sub: unknown): sub is PushSubscription {
  const s = sub as PushSubscription;
  return (
    !!s &&
    typeof s.endpoint === "string" &&
    s.endpoint.startsWith("https://") &&
    s.endpoint.length < 1000 &&
    typeof s.keys?.p256dh === "string" &&
    typeof s.keys?.auth === "string"
  );
}

async function getSubs(scope: Scope, who: string): Promise<PushSubscription[]> {
  const all = await store.hgetall(keyOf(scope));
  try {
    return all[who] ? JSON.parse(all[who]) : [];
  } catch {
    return [];
  }
}

export async function subscribe(scope: Scope, who: string, sub: PushSubscription) {
  const list = (await getSubs(scope, who)).filter((s) => s.endpoint !== sub.endpoint);
  list.unshift({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  await store.hset(keyOf(scope), who, JSON.stringify(list.slice(0, 5)), ttlOf(scope));
}

export async function unsubscribe(scope: Scope, who: string, endpoint: string) {
  const list = (await getSubs(scope, who)).filter((s) => s.endpoint !== endpoint);
  if (list.length) await store.hset(keyOf(scope), who, JSON.stringify(list), ttlOf(scope));
  else await store.hdel(keyOf(scope), who);
}

export async function isSubscribed(scope: Scope, who: string, endpoint: string) {
  return (await getSubs(scope, who)).some((s) => s.endpoint === endpoint);
}

export type Note = { title: string; body: string; url: string; tag?: string };

/** Sends to each listed person (all their devices). Never throws: notifications are best-effort. */
export async function notify(scope: Scope, people: string[] | "all", note: Note) {
  try {
    const all = await store.hgetall(keyOf(scope));
    const targets = people === "all" ? Object.keys(all) : people.filter((p) => all[p]);
    if (!targets.length) return 0;
    const keys = await vapidKeys();
    webpush.setVapidDetails("mailto:noreply@wordguess-groups.vercel.app", keys.publicKey, keys.privateKey);
    const payload = JSON.stringify(note);
    let sent = 0;
    await Promise.all(
      targets.map(async (who) => {
        let subs: PushSubscription[] = [];
        try {
          subs = JSON.parse(all[who]);
        } catch {}
        await Promise.all(
          subs.map(async (sub) => {
            try {
              await webpush.sendNotification(sub, payload, { TTL: 60 * 60 * 12, urgency: "high", topic: note.tag?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined });
              sent++;
            } catch (e) {
              const code = (e as { statusCode?: number }).statusCode;
              if (code === 404 || code === 410) await unsubscribe(scope, who, sub.endpoint); // device unsubscribed
              else console.error("[push] send failed", code, endpointId(sub.endpoint));
            }
          })
        );
      })
    );
    return sent;
  } catch (e) {
    console.error("[push] notify failed", e);
    return 0;
  }
}

/** Different message per person (e.g. their own rank). */
export async function notifyEach(scope: Scope, notes: Record<string, Note>) {
  await Promise.all(Object.entries(notes).map(([who, note]) => notify(scope, [who], note)));
}

/** Run `fn` only once per key (e.g. so a round-end notice isn't sent twice when two requests notice it together). */
export async function once(key: string, fn: () => Promise<unknown>, ttlSec = 60 * 60 * 48) {
  if (await store.setNX(`pushonce:${key}`, "1", ttlSec)) await fn();
}
