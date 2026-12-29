import { test } from "node:test";
import assert from "node:assert/strict";
import { playback } from "../lib/playback";
import type { get } from "@vercel/blob";
for (const support of [true, false])
  test(
    "Private video ranges with upstream byte support " + support,
    async () => {
      const read = (async (_path, options) => {
        const range = new Headers(options?.headers).get("range");
        const headers = new Headers();
        let text = "0123456789";
        if (range && support) {
          const [start, end] = range.slice(6).split("-").map(Number);
          headers.set("Content-Range", "bytes " + start + "-" + end + "/10");
          text = text.slice(start, end + 1);
        }
        return { headers, stream: new Response(text).body };
      }) as typeof get;
      for (const [range, expected, header] of [
        [null, "0123456789", null],
        ["bytes=0-1", "01", "bytes 0-1/10"],
        ["bytes=2-4", "234", "bytes 2-4/10"],
        ["bytes=-3", "789", "bytes 7-9/10"],
        ["bytes=8-", "89", "bytes 8-9/10"],
        ["bytes=5-20", "56789", "bytes 5-9/10"],
      ] as const) {
        const r = await playback("private.mp4", 10, "video/mp4", range, read);
        assert.equal(r.status, range ? 206 : 200);
        assert.equal(r.headers.get("Content-Range"), header);
        assert.equal(r.headers.get("Content-Length"), String(expected.length));
        assert.equal(await r.text(), expected);
      }
      assert.equal(
        (await playback("x", 10, "video/mp4", "bytes=20-", read)).status,
        416,
      );
    },
  );
