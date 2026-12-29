import { get } from "@vercel/blob";
import { query } from "./database";
import { Notice } from "./desk";
import { referenceField, type Schema, type Values } from "./catalog";

export async function transferImage(bytes: ArrayBuffer, ext: string) {
  const ticket = await fetch("https://api.wavespeed.ai/api/v3/media/uploads", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.WAVESPEED_API_KEY,
    },
    body: JSON.stringify({
      filename: "reference." + ext,
      size: bytes.byteLength,
    }),
  });
  if (!ticket.ok)
    throw new Notice("Could not prepare the WaveSpeed reference upload.");
  const data = (await ticket.json()).data;
  if (
    !data?.upload?.url?.startsWith("https://") ||
    !data.download_url?.startsWith("https://") ||
    data.upload.method !== "PUT"
  )
    throw new Notice("Invalid upload ticket.");
  const result = await fetch(data.upload.url, {
    method: "PUT",
    headers: data.upload.headers,
    redirect: "error",
    signal: AbortSignal.timeout(45000),
    body: bytes,
  });
  if (!result.ok) throw new Notice("Reference upload failed. Try again.");
  return data.download_url as string;
}
export async function withReference(
  person: string,
  ids: string[],
  schema: Schema,
  settings: Values,
) {
  const field = referenceField(schema);
  if (!field) throw new Notice("Choose a model with an image input.");
  const existing = settings[field.key] ?? [];
  if (field.plural && !Array.isArray(existing))
    throw new Notice("Check the reference URL list.");
  if (
    !ids.length ||
    ids.length > 12 ||
    (field.plural
      ? ids.length + existing.length > (field.max ?? 12)
      : ids.length !== 1)
  )
    throw new Notice(
      "Too many references for this model. Remove images or choose another model.",
    );
  const urls: string[] = [];
  for (let i = 0; i < ids.length; i += 3)
    urls.push(
      ...(await Promise.all(
        ids.slice(i, i + 3).map((id) => imageUrl(person, id)),
      )),
    );
  return {
    ...settings,
    [field.key]: field.plural ? [...urls, ...existing] : urls[0],
  };
}
async function imageUrl(person: string, id: string) {
  const row = (
    await query("SELECT path,bytes FROM studio_files WHERE id=$1 AND ready", [
      id,
    ])
  ).rows[0];
  const ext = row?.path.split(".").pop()?.toLowerCase();
  if (
    !row ||
    !["jpg", "jpeg", "png", "webp"].includes(ext) ||
    Number(row.bytes) > 20 * 1024 * 1024
  )
    throw new Notice("Select a JPG, PNG or WebP reference up to 20 MB.");
  const cached = (
    await query(
      "SELECT url FROM studio_references WHERE person=$1 AND fileid=$2 AND created>now()-interval '6 days'",
      [person, id],
    )
  ).rows[0];
  let url = cached?.url;
  if (!url) {
    const blob = await get(row.path, { access: "private" });
    if (!blob || blob.statusCode !== 200)
      throw new Notice("Unable to read the reference.");
    const bytes = await new Response(blob.stream).arrayBuffer();
    url = await transferImage(bytes, ext);
    await query(
      "INSERT INTO studio_references(person,fileid,url) VALUES($1,$2,$3) ON CONFLICT(person,fileid) DO UPDATE SET url=excluded.url,created=now()",
      [person, id, url],
    );
  }
  return url as string;
}
