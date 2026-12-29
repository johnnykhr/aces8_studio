import { transferImage, withReference } from "../lib/reference";
import { randomUUID, randomBytes, createECDH } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { NextRequest } from "next/server";
import { hash } from "../lib/auth";
import { defaults, plan, localDay } from "../lib/creative";
import { GET, POST } from "../app/api/[...path]/route";
import { collect, generate, downloadOutput } from "../lib/wave";
test("daily planning, spending, review and calendar boundaries", async (t) => {
  const pg = new PGlite();
  process.env.DATABASE_URL = "postgres://localhost/test";
  process.env.WAVESPEED_API_KEY = "test";
  process.env.BLOB_READ_WRITE_TOKEN = "test";
  process.env.CRON_SECRET = "test";
  const query = (s: string, args: any[]) => pg.query(s, args);
  Pool.prototype.query = query as any;
  Pool.prototype.connect = (async () => ({ query, release: () => {} })) as any;
  const origin = "https://studio.test";
  async function call(path: string, body?: object, role = "admin") {
    const req = new NextRequest(origin + "/api/" + path, {
      headers: {
        origin,
        "content-type": "application/json",
        cookie: "studio_session=" + role,
      },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await (body ? POST : GET)(req);
    return { status: res.status, ...(await res.json()) };
  }
  const action = (body: object, role?: string) => call("creative", body, role);
  assert.equal((await call("daily")).status, 401);
  assert.equal((await call("creative")).status, 401);
  for (const role of ["admin", "manager", "viewer"]) {
    await pg.query(
      "insert into studio_users(id,name,email,role) values($1,$1,$1,$1)",
      [role],
    );
    await pg.query(
      "insert into studio_sessions values ($1,$2,now()+interval '1 day')",
      [hash(role), role],
    );
  }
  const sub = { parent: "Marketing/Photos", name: "New Year 2027" };
  assert.equal((await call("folder", sub, "viewer")).status, 403);
  assert.equal((await call("folder", { ...sub, name: "a/b" })).status, 400);
  assert.equal((await call("folder", sub, "manager")).status, 200);
  assert.equal((await call("folder", sub)).status, 409);
  assert.deepEqual((await call("workspace")).folders, [
    "Marketing/Photos/New Year 2027",
  ]);
  const web = require("web-push");
  const deliveries: any[] = [];
  t.mock.method(
    web,
    "sendNotification",
    async (sub: any, payload: string, options: any) => {
      const request = web.generateRequestDetails(sub, payload, options);
      assert.match(request.headers.Authorization, /^vapid /);
      deliveries.push(JSON.parse(payload));
    },
  );
  const endpoint = "https://web.push.apple.com/test";
  const subscription = {
    endpoint,
    keys: {
      auth: randomBytes(16).toString("base64url"),
      p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
    },
  };
  const push = (action: string) =>
    call("push", { action, endpoint, subscription });
  assert.equal(
    (await call("push", { action: "enable", subscription }, "viewer")).status,
    403,
  );
  assert.equal(
    (
      await call("push", {
        action: "enable",
        subscription: { ...subscription, endpoint: "https://example.com/test" },
      })
    ).status,
    400,
  );
  const managerEndpoint = endpoint + "-manager";
  assert.equal(
    (
      await call(
        "push",
        {
          action: "enable",
          subscription: { ...subscription, endpoint: managerEndpoint },
        },
        "manager",
      )
    ).enabled,
    true,
  );
  const status = await push("status");
  assert.equal(status.enabled, false);
  assert.ok(status.publicKey);
  assert.equal(status.privateKey, undefined);
  assert.equal((await push("enable")).enabled, true);
  assert.equal((await push("status")).publicKey, status.publicKey);
  assert.equal((await push("test")).sent, true);
  assert.deepEqual(deliveries.pop(), { target: "test", count: 0 });
  const { notify } = await import("../lib/push");
  await notify("content", 1);
  assert.deepEqual(
    deliveries.splice(0),
    Array(2).fill({ target: "content", count: 1 }),
  );
  assert.equal(
    (
      await call(
        "push",
        { action: "disable", endpoint: managerEndpoint },
        "manager",
      )
    ).enabled,
    false,
  );
  delete process.env.WAVESPEED_API_KEY;
  const missing = await action({
    action: "rules",
    version: 0,
    rules: { ...defaults, budget: 30, active: true },
  });
  assert.match(missing.error, /WAVESPEED_API_KEY/);
  assert.doesNotMatch(missing.error, /CRON|BLOB|budget/i);
  process.env.WAVESPEED_API_KEY = "test";
  assert.equal((await action({ action: "plan" }, "viewer")).status, 403);
  assert.equal((await action({ action: "plan" })).status, 200);
  await action({ action: "plan" });
  const d = await call("creative");
  assert.equal(d.items.length, 5);
  assert.equal(d.items.filter((i: any) => i.kind === "Video").length, 2);
  assert.equal(d.rules.active, false);
  const a = d.items[0],
    b = d.items[1];
  assert.match((await action({ ...a, action: "generate" })).error, /cap/);
  assert.equal(
    (await action({ ...a, action: "generate" }, "manager")).status,
    403,
  );
  assert.equal(
    (
      await action({
        action: "rules",
        version: 0,
        rules: { ...defaults, budget: 0.02 },
      })
    ).status,
    200,
  );
  await pg.query(
    "UPDATE studio_users SET email='aces8.bot@chatgpt.com' WHERE id='manager'",
  );
  assert.equal(
    (await call("creative", undefined, "manager")).videoTester,
    true,
  );
  assert.equal(
    (await action({ ...a, action: "generate" }, "manager")).status,
    400,
  );
  assert.equal((await action({ action: "rules" }, "manager")).status, 403);
  await pg.query("UPDATE studio_users SET email='manager' WHERE id='manager'");
  assert.equal((await call("balance", undefined, "viewer")).status, 403);
  const original = global.fetch;
  try {
    for (const balance of [0, 12.345]) {
      global.fetch = async (url, opts) => {
        assert.equal(String(url), "https://api.wavespeed.ai/api/v3/balance");
        assert.equal(opts?.method, "GET");
        return Response.json({ data: { balance, privateInfo: "secret" } });
      };
      assert.deepEqual(await call("balance", undefined, "manager"), {
        status: 200,
        balance,
      });
    }
    global.fetch = async () => Response.json({ data: {} });
    assert.equal((await call("balance")).status, 502);
  } finally {
    global.fetch = original;
  }
  try {
    global.fetch = async (url, init) => {
      if (init?.method === "POST") {
        assert.match(String(url), /flux-dev/);
        return Response.json({ data: { id: "mock" } });
      }
      return Response.json({ data: { status: "failed" } });
    };
    assert.equal((await action({ ...a, action: "generate" })).status, 200);
    assert.equal((await action({ ...a, action: "generate" })).status, 400);
    assert.match((await action({ ...b, action: "generate" })).error, /cap/);
    assert.equal((await action({ action: "collect" })).status, 200);
    assert.equal(
      (await call("creative")).items.find((i: any) => i.id === a.id).state,
      "Failed",
    );
    assert.equal(
      (
        await action({
          action: "rules",
          version: 1,
          rules: { ...defaults, budget: 1, active: true, copywriter: true },
        })
      ).status,
      200,
    );
    const video = d.items.find((i: any) => i.kind === "Video");
    global.fetch = async (url, init) => {
      if (String(url).includes("chat/completions"))
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  prompt: "Rain on the coast",
                  caption: "Coastal light",
                }),
              },
            },
          ],
        });
      if (init?.method === "POST") {
        assert.match(String(url), /t2v-720p/);
        return Response.json({ data: { id: "example" } });
      }
      if (String(url).includes("predictions/"))
        return Response.json({
          data: {
            status: "completed",
            outputs: ["https://cdn.wavespeed.ai/test.mp4"],
          },
        });
      return new Response("0000ftypvideo");
    };
    await generate(video.id, video.rev, true);
    assert.match(
      await collect(async (path, body, opts) => {
        assert.equal(opts.access, "private");
        assert.match(path, /mp4$/);
      }),
      /^1 saved/,
    );
    const finished = (await call("creative")).items.find(
      (i: any) => i.id === video.id,
    );
    assert.deepEqual(deliveries.pop(), { target: "inbox", count: 1 });

    assert.equal(finished.state, "Review");
    assert.equal(finished.caption, "Coastal light");
    assert.ok(finished.file);
    const provider = global.fetch;
    global.fetch = async (url, init) => {
      if (String(url).endsWith("/v1/models"))
        return Response.json({
          data: [
            {
              id: "deepseek/deepseek-v4-flash",
              supported_parameters: ["temperature"],
            },
          ],
        });
      if (String(url).endsWith("/v3/models"))
        return Response.json({
          data: [
            "wavespeed-ai/wan-2.2/t2v-720p",
            "wavespeed-ai/flux-schnell",
          ].map((model_id, i) => ({
            model_id,
            type: i ? "text-to-image" : "text-to-video",
            api_schema: {
              api_schemas: [
                {
                  type: "model_run",
                  method: "POST",
                  api_path: "/api/v3/" + model_id,
                  request_schema: {
                    properties: {
                      prompt: { type: "string" },
                      duration: { type: "integer", enum: [5, 8] },
                      size: { type: "string" },
                      num_images: { type: "integer" },
                      ...(i
                        ? {
                            images: {
                              type: "array",
                              items: { type: "string" },
                            },
                          }
                        : {}),
                    },
                    required: ["prompt"],
                  },
                },
              ],
            },
          })),
        });
      if (String(url).endsWith("/model/price"))
        return Response.json({ data: { discounted_price: 0.3 } });
      if (String(url).includes("t2v-720p"))
        assert.equal(JSON.parse(String(init?.body)).duration, 8);
      return provider(url, init);
    };
    assert.equal((await call("models", {})).models.length, 2);
    const preview = {
      id: randomUUID(),
      model: "wavespeed-ai/wan-2.2/t2v-720p",
      cost: 310,
      settings: { duration: 8, size: "720*1280" },
      options: { temperature: 0.2 },
      writer: "deepseek/deepseek-v4-flash",
      prompt: "The Sarawak coast",
      kind: "Video",
    };
    assert.equal((await call("estimate", preview)).cost, 310);
    assert.equal((await call("preview", { ...preview, cost: 1 })).status, 400);
    assert.equal(
      (await call("estimate", { ...preview, settings: { duration: 11 } }))
        .status,
      400,
    );
    const created = (await call("creative")).items.find(
      (i: any) => i.id === a.id,
    ).created;
    assert.ok(Number.isFinite(Date.parse(created)));
    const before = (await call("creative")).items.length;
    for (const role of ["manager", "viewer"])
      assert.equal((await call("preview", preview, role)).status, 403);
    assert.equal(
      (await call("preview", { ...preview, kind: "Image" })).status,
      400,
    );
    assert.equal(
      (await call("preview", { ...preview, writer: "unknown" })).status,
      400,
    );
    const existing = randomUUID();
    await pg.query(
      "INSERT INTO studio_files(id,path) VALUES($1,'existing.jpg')",
      [existing],
    );
    assert.equal(
      (await call("preview", { ...preview, id: existing })).status,
      400,
    );
    assert.equal(
      (await call("preview", { ...preview, reference: existing })).status,
      400,
    );
    const draft = await call("preview", {
      ...preview,
      context: { title: "Bali", caption: "Original caption" },
    });
    const active = (await call("previews", {})).runs[0];
    assert.equal(active.status, "Pending");
    assert.equal(active.context.title, "Bali");
    assert.equal(active.context.settings.duration, 8);
    assert.equal(active.copy.caption, "Coastal light");
    assert.equal((await call("previews", {}, "viewer")).status, 403);
    assert.equal(draft.caption, "Coastal light", JSON.stringify(draft));
    assert.equal((await call("preview", preview)).status, 400);
    assert.match(
      await collect(async () => {}, undefined, preview.id),
      /^0 saved/,
    );
    const checked = await call("preview-status", { id: preview.id });
    assert.equal(checked.asset.id, preview.id);
    assert.equal(checked.copy.caption, "Coastal light");
    assert.equal((await call("previews", {})).runs[0].status, "Complete");
    assert.equal(checked.asset.ext, "mp4");
    assert.equal((await call("creative")).items.length, before);
    assert.equal(deliveries.length, 0);
    global.fetch = async (url, init) => {
      if (init?.method === "POST") {
        if (String(url).endsWith("/model/price"))
          return Response.json({ data: { price: 0.006 } });
        assert.match(String(url), /flux-schnell/);
        assert.match(
          JSON.parse(String(init.body)).prompt,
          /preserve it exactly/,
        );
        assert.deepEqual(JSON.parse(String(init.body)).images, [
          "https://cdn.wavespeed.ai/logo.png",
          "https://cdn.wavespeed.ai/second.png",
        ]);
        return Response.json({ data: { id: "image" } });
      }
      if (String(url).includes("predictions/"))
        return Response.json({
          data: {
            status: "completed",
            outputs: [
              "https://cdn.wavespeed.ai/test.png",
              "https://cdn.wavespeed.ai/test2.png",
            ],
          },
        });
      return new Response(Buffer.from("89504e470d0a1a0a", "hex"));
    };
    await assert.rejects(
      withReference(
        "admin",
        ["one", "two"],
        { properties: { image: { type: "string" } } },
        {},
      ),
      /Too many/,
    );
    await assert.rejects(
      withReference(
        "admin",
        ["one", "two"],
        { properties: { images: { type: "array", maxItems: 2 } } },
        { images: ["url"] },
      ),
      /Too many/,
    );
    const image = {
      ...preview,
      id: randomUUID(),
      writer: "none",
      kind: "Image",
      model: "wavespeed-ai/flux-schnell",
      cost: 6,
      settings: { num_images: 2 },
      options: {},
    };
    await pg.query(
      "INSERT INTO studio_files(id,name,path,ready) VALUES('ref','logo.png','studio/logo.png',true),('second','second.png','studio/second.png',true)",
    );
    await pg.query(
      "INSERT INTO studio_references(person,fileid,url) VALUES('admin','ref','https://cdn.wavespeed.ai/logo.png'),('admin','second','https://cdn.wavespeed.ai/second.png')",
    );
    assert.equal(
      (await call("preview", { ...image, reference: ["ref", "second"] }))
        .status,
      200,
    );
    await collect(async () => {}, undefined, image.id);
    assert.equal(
      (await call("preview-status", { id: image.id })).extras.length,
      1,
    );
    assert.equal(
      (await call("preview-status", { id: image.id })).asset.ext,
      "png",
    );
    assert.equal(deliveries.length, 0);
    global.fetch = async (url, init) => {
      if (String(url).endsWith("media/uploads")) {
        assert.equal(JSON.parse(String(init?.body)).size, 12);
        return Response.json({
          data: {
            download_url: "https://cdn.wavespeed.ai/logo.png",
            upload: {
              url: "https://storage.test/put",
              method: "PUT",
              headers: { "Content-Type": "image/png" },
            },
          },
        });
      }
      assert.equal(init?.method, "PUT");
      assert.equal(new Headers(init?.headers).has("Authorization"), false);
      return new Response(null, { status: 204 });
    };
    assert.equal(
      await transferImage(new ArrayBuffer(12), "png"),
      "https://cdn.wavespeed.ai/logo.png",
    );
    await assert.rejects(downloadOutput("https://example.com/unsafe", false));
  } finally {
    global.fetch = original;
  }
  assert.equal((await action({ ...b, action: "reject" })).status, 200);
  assert.equal((await action({ ...b, action: "restore" })).status, 400);
  assert.equal((await action({ ...b, rev: 1, action: "restore" })).status, 200);
  await pg.query(
    "INSERT INTO studio_files(id,name,path,ready) VALUES('photo','image.jpg','studio/image.jpg',true)",
  );
  const brief = { ...plan(localDay(), defaults)[0], file: "photo" };
  const saved = await action({ ...b, rev: 2, action: "save", brief });
  assert.equal(saved.status, 200, JSON.stringify(saved));
  assert.deepEqual(deliveries.pop(), { target: "inbox", count: 1 });
  assert.equal((await call("workspace")).pending, 2);
  assert.equal((await push("disable")).enabled, false);
  assert.equal((await push("status")).enabled, false);
  const date = localDay(5) + "T16:45";
  const approve = { id: b.id, rev: 3, action: "approve", checked: true, date };
  for (const invalid of [
    undefined,
    "2099-02-30T12:00",
    localDay(-1) + "T16:45",
  ]) {
    assert.equal((await action({ ...approve, date: invalid })).status, 400);
  }
  assert.equal((await action(approve, "viewer")).status, 403);
  assert.equal(
    (await action({ ...approve, checked: false }, "manager")).status,
    400,
  );
  assert.equal((await action(approve, "manager")).status, 200);
  assert.equal((await action(approve)).status, 400);
  const firstBoard = await call("workspace");
  const move = {
    action: "reschedule",
    postId: firstBoard.posts[0].id,
    date: localDay(6) + "T16:45",
    version: firstBoard.version,
  };
  assert.equal((await action(move, "viewer")).status, 403);
  assert.equal(
    (await action({ ...move, date: localDay(-1) + "T16:45" })).status,
    400,
  );
  assert.equal((await action(move, "manager")).status, 200);
  assert.equal((await action(move)).status, 400);
  assert.equal((await call("workspace")).posts[0].date, move.date);
  assert.equal(
    (await call("creative")).items.find((i: any) => i.id === b.id).date,
    move.date,
  );
  assert.equal(
    (await action({ ...move, version: move.version + 1, date })).status,
    200,
  );
  assert.equal(
    (await action({ id: b.id, rev: 6, action: "delete" })).status,
    400,
  );
  const w = await call("workspace");
  assert.equal(w.posts.length, 1);
  assert.equal(w.posts[0].file, "photo");
  assert.equal(w.posts[0].date, date);
  assert.equal(w.posts[0].status, "Scheduled");
  assert.equal(
    (await call("creative")).items.find((i: any) => i.id === b.id).date,
    date,
  );
  const second = { ...brief, title: "Second post" };
  await action({ action: "save", brief: second });
  const other = (await call("creative")).items.find(
    (i: any) => i.title === second.title,
  );
  assert.match(
    (await action({ ...approve, id: other.id, rev: other.rev })).error,
    /already booked/,
  );
  assert.equal((await call("workspace")).posts.length, 1);
  assert.equal((await action({ ...other, action: "delete" })).status, 400);
  assert.equal((await action({ ...other, action: "reject" })).status, 200);
  const remove = { id: other.id, rev: other.rev + 1, action: "delete" };
  assert.equal((await action(remove, "viewer")).status, 403);
  assert.equal((await action(remove, "manager")).status, 200);
  assert.equal(
    (await call("creative")).items.some((i: any) => i.id === other.id),
    false,
  );
  assert.equal(
    (await action({ ...remove, rev: remove.rev + 1, action: "restore" }))
      .status,
    400,
  );
  const draftItem = (await call("creative")).items.find(
    (i: any) => i.state === "Draft",
  );
  assert.equal((await action({ ...draftItem, action: "delete" })).status, 200);
  const posts = Array.from({ length: 31 }, (_, i) => ({
    ...w.posts[0],
    id: 100 + i,
  }));
  const board = { version: w.version, tasks: [], posts, message: "schedule" };
  assert.equal((await call("workspace", board, "manager")).status, 400);
  assert.match((await call("workspace", board)).error, /30/);
  assert.equal(
    (await call("workspace", { ...board, posts: posts.slice(0, 30) })).status,
    200,
  );
  assert.equal(deliveries.length, 0);
  await push("enable");
  const review = {
    ...board,
    version: board.version + 1,
    posts: posts.slice(0, 2).map((p) => ({ ...p, status: "In review" })),
  };
  assert.equal((await call("workspace", review)).status, 200);
  assert.deepEqual(deliveries.pop(), { target: "content", count: 2 });
  assert.equal(
    (await call("workspace", { ...review, version: review.version + 1 }))
      .status,
    200,
  );
  assert.equal(deliveries.length, 0);
  const manual = {
    action: "schedulePost",
    postId: review.posts[0].id,
    version: (await call("workspace")).version,
    date: localDay(7) + "T14:30",
  };
  assert.equal((await action(manual, "manager")).status, 400);
  assert.equal(
    (await action({ ...manual, checked: true }, "manager")).status,
    200,
  );
  assert.equal((await call("workspace")).posts[0].date, manual.date);
  const place = {
    action: "place",
    postId: review.posts[1].id,
    version: (await call("workspace")).version,
    date: localDay(9) + "T16:45",
  };
  assert.equal((await action(place, "viewer")).status, 403);
  assert.equal((await action(place, "manager")).status, 200);
  const proposed = (await call("workspace")).posts[1];
  assert.equal(proposed.placed, true);
  assert.equal(proposed.status, "In review");
  assert.equal(proposed.date, place.date);
  const pending = (await call("creative")).items.find(
    (i: any) => i.state === "Review",
  );
  const movePending = {
    action: "place",
    id: pending.id,
    rev: pending.rev,
    date: localDay(8) + "T" + pending.date.slice(11),
  };
  assert.equal((await action(movePending)).status, 200);
  assert.equal((await action(movePending)).status, 400);
  const planned = (await call("creative")).items.find(
    (i: any) => i.id === pending.id,
  );
  assert.equal(planned.placed, true);
  assert.equal(planned.state, "Review");
  assert.equal(planned.date, movePending.date);
  const personal = (await call("previews", {})).runs
    .filter((r: any) => r.status === "Complete")
    .map((r: any) => r.candidate);
  const mine = personal.find((i: any) => i.title === "Bali");
  const secondRun = personal.find((i: any) => i.id !== mine.id);
  assert.ok(mine && secondRun);
  const row = (i: any) => ({ id: i.id, rev: i.rev });
  assert.equal(
    (await action({ ...row(mine), action: "delete" }, "manager")).status,
    400,
  );
  const batch = {
    action: "bulk",
    operation: "reject",
    rows: [row(mine), row(secondRun)],
  };
  assert.equal((await action(batch, "viewer")).status, 403);
  assert.equal((await action(batch)).status, 200);
  assert.equal((await action(batch)).status, 400);
  const rejected = (await call("previews", {})).runs
    .map((r: any) => r.candidate)
    .filter((i: any) => i.state === "Rejected");
  assert.equal(rejected.length, 2);
  assert.equal(
    (
      await action({
        ...batch,
        operation: "delete",
        rows: [row(rejected[0]), row(mine)],
      })
    ).status,
    400,
  );
  assert.equal(
    (await call("previews", {})).runs.filter(
      (r: any) => r.candidate.state === "Rejected",
    ).length,
    2,
  );
  for (const i of rejected)
    assert.equal((await action({ ...row(i), action: "restore" })).status, 200);
  const generation = { id: mine.id, rev: 2, date: localDay(10) + "T13:30" };
  const pair = {
    action: "bulk",
    operation: "approve",
    checked: true,
    rows: [generation, { ...row(planned), date: generation.date }],
  };
  assert.equal((await action(pair)).status, 400);
  assert.equal((await call("workspace")).posts.length, 2);
  pair.rows[1].date = localDay(10) + "T14:30";
  assert.equal((await action({ ...pair, checked: false })).status, 400);
  const booked = await action(pair);
  assert.equal(booked.status, 200, JSON.stringify(booked));
  assert.equal((await call("workspace")).posts.length, 4);
  assert.equal(
    (await call("previews", {})).runs.some(
      (r: any) => r.candidate.id === mine.id,
    ),
    false,
  );
  const otherDraft = (await call("creative")).items.find(
    (i: any) => i.state === "Draft",
  );
  assert.equal(
    (
      await action({
        action: "bulk",
        operation: "delete",
        rows: [{ id: secondRun.id, rev: 2 }, row(otherDraft)],
      })
    ).status,
    200,
  );
  assert.equal(
    (await call("previews", {})).runs.some(
      (r: any) => r.candidate.id === secondRun.id,
    ),
    false,
  );
  assert.ok((await call("preview-status", { id: secondRun.preview })).asset);
  assert.equal((await call("logout", {})).status, 200);
  assert.equal(
    (await pg.query("SELECT endpoint FROM studio_push")).rows.length,
    0,
  );
  await pg.close();
});
import { directory, childrenOf, inside } from "../lib/folders";
test("folder boundaries and nested navigation", () => {
  const paths = directory(
    [],
    [
      "Marketing/Photos/New Year 2027",
      "Marketing/Photos",
      "Marketing/Photoshoot",
    ],
  );
  assert.deepEqual(childrenOf(paths, ""), ["Marketing"]);
  assert.deepEqual(childrenOf(paths, "Marketing/Photos"), [
    "Marketing/Photos/New Year 2027",
  ]);
  assert.equal(inside("Marketing/Photoshoot", "Marketing/Photos"), false);
});
