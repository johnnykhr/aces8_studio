import { z } from "zod";
import { query as q } from "./database";
import { Notice } from "./desk";
import { hash } from "./auth";

type Keys = { publicKey: string; privateKey: string };
const web: {
  generateVAPIDKeys(): Keys;
  sendNotification(
    subscription: Subscription,
    payload: string,
    options: {
      TTL: number;
      timeout: number;
      vapidDetails: Keys & { subject: string };
    },
  ): Promise<unknown>;
} = require("web-push");

// Only send to recognized browser push services. Never follow a client-provided URL to an arbitrary host.
const endpoint = z
  .string()
  .max(4096)
  .refine((value) => {
    try {
      const u = new URL(value);
      return (
        value.startsWith("https://" + u.hostname + "/") &&
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !u.port &&
        !u.hash &&
        ([
          "fcm.googleapis.com",
          "updates.push.services.mozilla.com",
          "web.push.apple.com",
        ].includes(u.hostname) ||
          /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname))
      );
    } catch {
      return false;
    }
  }, "Unsupported push service");
const subscription = z.object({
  endpoint,
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z.string().regex(/^B[\w-]{86}$/),
  }),
});
type Subscription = z.infer<typeof subscription>;
async function keys(): Promise<Keys> {
  let row = (await q("SELECT public,secret FROM studio_push_keys WHERE id=1"))
    .rows[0];
  if (!row) {
    const pair = web.generateVAPIDKeys();
    await q(
      "INSERT INTO studio_push_keys(id,public,secret) VALUES(1,$1,$2) ON CONFLICT DO NOTHING",
      [pair.publicKey, pair.privateKey],
    );
    row = (await q("SELECT public,secret FROM studio_push_keys WHERE id=1"))
      .rows[0];
  }
  return { publicKey: row.public, privateKey: row.secret };
}
type Target = "inbox" | "content" | "test";
async function deliver(
  sub: Subscription,
  pair: Keys,
  target: Target,
  count: number,
) {
  try {
    await web.sendNotification(sub, JSON.stringify({ target, count }), {
      TTL: target === "test" ? 120 : 21600,
      timeout: 5000,
      vapidDetails: { ...pair, subject: "https://aces8studio.vercel.app/" },
    });
    return true;
  } catch (error) {
    if ([404, 410].includes((error as { statusCode: number }).statusCode))
      await q("DELETE FROM studio_push WHERE endpoint=$1", [sub.endpoint]);
    return false;
  }
}
export async function notify(target: Exclude<Target, "test">, count: number) {
  if (count < 1) return;
  try {
    const rows = (
      await q(
        "SELECT p.subscription FROM studio_push p JOIN studio_users u ON u.id=p.person WHERE u.active AND u.role IN ('admin','manager')",
      )
    ).rows;
    if (!rows.length) return;
    const pair = await keys();
    const sent = await Promise.allSettled(
      rows.map((row) =>
        deliver(subscription.parse(row.subscription), pair, target, count),
      ),
    );
    if (sent.some((r) => r.status === "rejected" || !r.value))
      console.warn("Some Studio notifications could not be delivered");
  } catch {
    console.warn("Studio notification delivery unavailable");
  }
}
export async function managePush(
  person: string,
  token: string,
  input: unknown,
) {
  const b = z
    .object({
      action: z.enum(["status", "enable", "disable", "test"]),
      endpoint: endpoint.optional(),
      subscription: subscription.optional(),
    })
    .parse(input);
  if (b.action === "enable") {
    const sub = subscription.parse(b.subscription);
    await q(
      "INSERT INTO studio_push(endpoint,person,subscription,session_hash) VALUES($1,$2,$3,$4) ON CONFLICT(endpoint) DO UPDATE SET person=excluded.person,subscription=excluded.subscription,session_hash=excluded.session_hash",
      [sub.endpoint, person, JSON.stringify(sub), hash(token)],
    );
    return { enabled: true };
  }
  if (b.action === "disable") {
    await q("DELETE FROM studio_push WHERE person=$1 AND endpoint=$2", [
      person,
      endpoint.parse(b.endpoint),
    ]);
    return { enabled: false };
  }
  const row =
    b.endpoint &&
    (
      await q(
        "SELECT subscription FROM studio_push WHERE person=$1 AND endpoint=$2",
        [person, b.endpoint],
      )
    ).rows[0];
  if (b.action === "test") {
    if (!row || !(await deliver(row.subscription, await keys(), "test", 0)))
      throw new Notice(
        "Test failed. Turn alerts off and on again, then retry.",
      );
    return { sent: true };
  }
  if (row)
    await q(
      "UPDATE studio_push SET session_hash=$1 WHERE person=$2 AND endpoint=$3",
      [hash(token), person, b.endpoint],
    );
  return { enabled: !!row, publicKey: (await keys()).publicKey };
}
