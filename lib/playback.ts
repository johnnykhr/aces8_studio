import { get } from "@vercel/blob";

export async function playback(
  path: string,
  size: number,
  type: string,
  range: string | null,
  read: typeof get = get,
) {
  const headers = new Headers({
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private,no-store,no-transform",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  const match = range?.match(/^bytes=(\d*)-(\d*)$/i);
  const partial = !!match && !!(match[1] || match[2]);
  const start = partial
    ? match[1]
      ? Number(match[1])
      : Math.max(0, size - Number(match[2]))
    : 0;
  const end =
    partial && match[1] && match[2]
      ? Math.min(size - 1, Number(match[2]))
      : size - 1;
  if (start > end || !Number.isSafeInteger(size) || size <= 0) {
    headers.set("Content-Range", "bytes */" + size);
    return new Response(null, { status: 416, headers });
  }
  const blob = await read(path, {
    access: "private",
    headers: partial ? { Range: "bytes=" + start + "-" + end } : undefined,
  });
  if (!blob?.stream) return new Response(null, { status: 404 });
  let body = blob.stream;
  const expected = "bytes " + start + "-" + end + "/" + size;
  if (partial) {
    const received = blob.headers.get("content-range");
    if (received && received !== expected) {
      await body.cancel();
      return new Response(null, { status: 502 });
    }
    if (!received && (start !== 0 || end !== size - 1)) {
      // Some storage proxies ignore Range. Slice as a stream without buffering a whole video.
      let offset = 0;
      body = body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            const base = offset;
            offset += chunk.length;
            if (offset > start)
              controller.enqueue(
                chunk.subarray(Math.max(0, start - base), end + 1 - base),
              );
            if (offset > end) controller.terminate();
          },
        }),
      );
    }
    headers.set("Content-Range", expected);
  }
  headers.set("Content-Length", String(end - start + 1));
  return new Response(body, { status: partial ? 206 : 200, headers });
}
