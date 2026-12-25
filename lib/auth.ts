import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Query } from "./database";
export const secret = () => randomBytes(32).toString("hex");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export async function derive(password: string, salt = secret()) {
  const key = await new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (e, k) => (e ? reject(e) : resolve(k)),
    ),
  );
  return salt + ":" + key.toString("hex");
}
export async function matches(password: string, stored: string | null) {
  const result = await derive(password, stored?.split(":")[0]);
  return !!stored && timingSafeEqual(Buffer.from(result), Buffer.from(stored));
}
export async function session(q: Query, token: string) {
  if (!token) return;
  return (
    await q(
      "SELECT u.id,u.name,u.role,u.email,u.active FROM studio_users u JOIN studio_sessions s ON u.id=s.person WHERE s.token=$1 AND u.active AND s.expires>now()",
      [hash(token)],
    )
  ).rows[0];
}
export async function update(q: Query, version: number, content: unknown) {
  return (
    await q(
      "UPDATE studio_board SET version=version+1,content=$1 WHERE id=1 AND version=$2 RETURNING version",
      [JSON.stringify(content), version],
    )
  ).rows[0]?.version;
}
