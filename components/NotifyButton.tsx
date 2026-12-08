"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Modal } from "./Modal";

export type PushScope = { kind: "room"; pin: string; pid: string } | { kind: "league"; code: string };

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on" | "busy";

const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const body = (scope: PushScope) =>
  scope.kind === "room" ? { scope: "room", pin: scope.pin, pid: scope.pid } : { scope: "league", code: scope.code };

async function registration() {
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  return reg;
}

/**
 * Turns push notifications on or off for one game or league on this device.
 * If the person has already allowed notifications on this device, new games are linked automatically.
 */
export function NotifyButton({ scope, label, compact }: { scope: PushScope; label?: string; compact?: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [err, setErr] = useState("");
  const [guide, setGuide] = useState(false);
  const scopeKey = JSON.stringify(scope);

  const refresh = useCallback(async () => {
    const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) return setState(isIOS() && !isStandalone() ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return setState("denied");
    try {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (!sub || Notification.permission !== "granted") return setState("off");
      const { subscribed } = await api<{ subscribed: boolean }>("/api/push", { action: "status", endpoint: sub.endpoint, ...body(scope) });
      if (!subscribed) {
        // already allowed on this device: link this game too, no need to ask again
        await api("/api/push", { action: "subscribe", subscription: sub.toJSON(), ...body(scope) });
      }
      setState("on");
    } catch {
      setState("off");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const enable = async () => {
    setErr("");
    setState("busy");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const reg = await registration();
      const { publicKey } = await api<{ publicKey: string }>("/api/push");
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
      await api("/api/push", { action: "subscribe", subscription: sub.toJSON(), ...body(scope) });
      setState("on");
      reg.showNotification("🔔 Notifications are on", {
        body: scope.kind === "league" ? "We’ll let you know when it’s your turn and how your matches end." : "We’ll let you know when the game starts and when rounds end.",
        icon: "/icon-192.png",
        badge: "/badge-96.png",
      });
    } catch (e) {
      setErr((e as Error).message || "Couldn’t turn on notifications");
      setState("off");
    }
  };

  const disable = async () => {
    setState("busy");
    try {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) await api("/api/push", { action: "unsubscribe", endpoint: sub.endpoint, ...body(scope) });
    } finally {
      setState("off");
    }
  };

  if (state === "loading" || state === "unsupported") return null;
  if (state === "ios-install" && scope.kind === "room") return null; // group games are short; the iPhone install route is for leagues

  const text = label ?? (scope.kind === "league" ? "Notify me when it’s my turn" : "Notify me when the game starts");

  return (
    <>
      {state === "on" ? (
        <button className={`btn ghost ${compact ? "sm" : ""}`} onClick={disable} title="Tap to turn off notifications for this game">
          🔔 {compact ? "On" : "Notifications on"}
        </button>
      ) : state === "denied" ? (
        <span className={`badge ${compact ? "" : "warn"}`} title="Allow notifications for this site in your browser or phone settings">
          🔕 Notifications blocked in settings
        </span>
      ) : state === "ios-install" ? (
        <button className={`btn ${compact ? "ghost sm" : "pink"}`} onClick={() => setGuide(true)}>
          🔔 {compact ? "Notify me" : text}
        </button>
      ) : (
        <button className={`btn ${compact ? "ghost sm" : "pink"}`} onClick={enable} disabled={state === "busy"}>
          🔔 {state === "busy" ? "Turning on…" : compact ? "Notify me" : text}
        </button>
      )}
      {err && <span className="error small"> {err}</span>}
      {guide && (
        <Modal title="🔔 Notifications on iPhone" onClose={() => setGuide(false)}>
          <div className="stack small">
            <p style={{ margin: 0 }}>iPhones only allow website notifications once the site is on your Home Screen. It takes 20 seconds:</p>
            <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
              <li>
                Tap the <b>Share</b> button <span aria-hidden>⬆️</span> at the bottom of Safari.
              </li>
              <li>
                Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.
              </li>
              <li>
                Open <b>WordRush</b> from your Home Screen.
              </li>
              <li>
                Tap <b>Already joined? Sign in with your PIN</b>, choose your name and enter your PIN.
              </li>
              <li>
                Tap <b>🔔 Notify me</b> and choose <b>Allow</b>.
              </li>
            </ol>
            <p className="muted" style={{ margin: 0 }}>
              Not seeing Add to Home Screen? Make sure you’re in Safari (not inside WhatsApp or Instagram), and that your iPhone is on iOS 16.4 or later.
            </p>
            <button className="btn" onClick={() => setGuide(false)}>
              Got it
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
