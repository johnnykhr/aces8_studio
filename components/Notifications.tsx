import { useRef, useState } from "react";
import { Bell, ChevronRight, Inbox, Files } from "lucide-react";
import { api } from "../lib/client";
import type { Data } from "../lib/model";

type Device = {
  manager: PushManager;
  subscription: PushSubscription | null;
  enabled: boolean;
  publicKey: string;
};
export function Notifications({
  data,
  visit,
}: {
  data: Data;
  visit: (target: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [device, set] = useState<Device>();
  const [message, say] = useState("");
  const [busy, lock] = useState(false);
  const inbox = data.pending ?? 0;
  const posts = data.posts.filter((p) => p.status === "In review").length;
  const total = inbox + posts;
  async function run(action: "load" | "enable" | "disable" | "test") {
    lock(true);
    say("");
    try {
      if (action === "load") {
        set(undefined);
        if (
          /iPhone|iPad|iPod/.test(navigator.userAgent) ||
          (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
        ) {
          if (
            !matchMedia("(display-mode: standalone)").matches &&
            !(navigator as Navigator & { standalone?: boolean }).standalone
          )
            return say(
              "In Safari, choose Share → Add to Home Screen. Open Studio from its icon to turn on alerts.",
            );
        }
        if (!(
          "serviceWorker" in navigator &&
          "PushManager" in window &&
          "Notification" in window
        ))
          return say(
            "This browser does not support push notifications. You can still check pending reviews here.",
          );
        await navigator.serviceWorker.register("/studio-sw.js");
        const manager = (await navigator.serviceWorker.ready).pushManager;
        const subscription = await manager.getSubscription();
        const result = await api("push", {
          action: "status",
          endpoint: subscription?.endpoint,
        });
        set({ manager, subscription, ...result });
        if (subscription && result.enabled)
          localStorage.studioPushEndpoint = subscription.endpoint;
        if (Notification.permission === "denied")
          say(
            "Allow notifications for ACES8 Studio in your device or browser settings, then reopen this panel.",
          );
        return;
      }
      if (!device) return;
      let sub = device.subscription;
      if (action === "enable") {
        if ((await Notification.requestPermission()) !== "granted")
          return say(
            "Alerts are off. Allow notifications in device or browser settings and try again.",
          );
        const key = Uint8Array.from(
          atob(device.publicKey.replace(/-/g, "+").replace(/_/g, "/")),
          (c) => c.charCodeAt(0),
        );
        const old = sub?.options.applicationServerKey;
        if (sub && old && !key.every((v, i) => new Uint8Array(old)[i] === v)) {
          await sub.unsubscribe();
          sub = null;
        }
        sub ??= await device.manager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        await api("push", { action, subscription: sub.toJSON() });
        set({ ...device, subscription: sub, enabled: true });
        localStorage.studioPushEndpoint = sub.endpoint;
        say("Alerts are on. Send a test to check this device.");
      } else if (sub) {
        await api("push", { action, endpoint: sub.endpoint });
        if (action === "disable") {
          set({ ...device, subscription: null, enabled: false });
          localStorage.removeItem("studioPushEndpoint");
          await sub.unsubscribe().catch(() => false);
          say("Alerts are off on this device.");
        } else say("Test sent. Check your device notifications.");
      }
    } catch (e) {
      say(
        e instanceof Error
          ? e.message
          : "Could not update notifications. Please retry.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button
        className="reviewBell"
        title="Notifications"
        aria-label={"Notifications, " + total + " pending"}
        onClick={() => {
          ref.current?.showModal();
          void run("load");
        }}
      >
        <Bell />
        {total > 0 && <span>{total > 99 ? "99+" : total}</span>}
      </button>
      <dialog
        className="sdPanel reviewPanel"
        ref={ref}
        aria-labelledby="reviewTitle"
      >
        <div className="sdTop">
          <span>
            <Bell />
          </span>
          <button
            aria-label="Close notifications"
            onClick={() => ref.current?.close()}
          >
            ✕
          </button>
        </div>
        <h2 id="reviewTitle">Notifications</h2>
        <p>
          {total
            ? "Review content and choose a posting time."
            : "You're all caught up."}
        </p>
        {(
          [
            ["inbox", "Approval Inbox", inbox, Inbox],
            ["content", "Posts in review", posts, Files],
          ] as const
        ).map(([target, label, count, Icon]) => (
          <button
            key={target}
            className="reviewLink"
            onClick={() => {
              ref.current?.close();
              visit(target);
            }}
          >
            <Icon />
            {label}
            <b>{count}</b>
            <ChevronRight />
          </button>
        ))}
        <h3>Approval alerts</h3>
        <p>
          Get a notification on this device when new content is ready, even when
          Studio is closed.
        </p>
        <p role="status">{busy ? "Checking notifications…" : message}</p>
        {device && (
          <div className="sdActions">
            {device.enabled && (
              <button disabled={busy} onClick={() => run("disable")}>
                Turn off
              </button>
            )}
            <button
              className="primary"
              disabled={busy}
              onClick={() => run(device.enabled ? "test" : "enable")}
            >
              {device.enabled ? "Send test" : "Enable notifications"}
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
