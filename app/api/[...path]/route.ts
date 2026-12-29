import { withReference } from "../../../lib/reference";
import { catalog, settingsFor, previewConfig } from "../../../lib/waveCatalog";
import { playback } from "../../../lib/playback";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { get, head } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { z } from "zod";
import { query as q, transaction } from "../../../lib/database";
import {
  derive,
  hash,
  secret,
  matches,
  session,
  update,
} from "../../../lib/auth";
import { records, title } from "../../../lib/model";
import { desk, editDesk, Notice, validateBoard } from "../../../lib/desk";
import { notify, managePush } from "../../../lib/push";
import { brief as previewBrief, localDay } from "../../../lib/creative";
import {
  startPreview,
  previewList,
  checkPreview,
  generate,
  collect,
  daily,
  waveBalance,
} from "../../../lib/wave";
export const maxDuration = 180;
export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, n = 400) => json({ error }, n);
const cookie = "studio_session";
const email = z.email().max(254).toLowerCase(),
  password = z.string().min(12).max(200);
const folder = z
  .string()
  .max(150)
  .regex(/^[\p{L}\p{N} _\-/]+$/u);
const types = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "audio/mpeg",
];
const limit = 512 * 1024 * 1024;
async function route(req: NextRequest) {
  try {
    const path = req.nextUrl.pathname.slice(5),
      write = req.method === "POST";
    if (
      write &&
      (req.headers.get("origin") !== req.nextUrl.origin ||
        !req.headers.get("content-type")?.startsWith("application/json"))
    )
      return fail("Invalid request origin", 403);
    if (!process.env.DATABASE_URL)
      return fail(
        "Workspace offline. Connect Postgres in Vercel and redeploy.",
        503,
      );
    if (!write && ["daily", "collect"].includes(path)) {
      if (
        !process.env.CRON_SECRET ||
        req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
      )
        return fail("Unauthorized", 401);
      return json({ message: await (path === "daily" ? daily() : collect()) });
    }
    const token = req.cookies.get(cookie)?.value || "";
    const b = write ? await req.json() : {};
    if (write && path === "logout") {
      await q(
        "DELETE FROM studio_push WHERE session_hash=$1 OR (endpoint=$2 AND person IN (SELECT person FROM studio_sessions WHERE token=$1))",
        [hash(token), typeof b.endpoint === "string" ? b.endpoint : null],
      );
      await q("DELETE FROM studio_sessions WHERE token=$1", [hash(token)]);
      const r = json({ ok: true });
      r.cookies.delete(cookie);
      return r;
    }
    if (write && ["login", "setup", "activate"].includes(path)) {
      const address = email.parse(b.email),
        pw = password.parse(b.password);
      const ip =
        req.headers.get("x-vercel-forwarded-for") ||
        req.headers.get("x-real-ip") ||
        "local";
      for (const value of [ip, address]) {
        const count = (
          await q(
            `INSERT INTO studio_rate VALUES($1,1,now()+interval '10 minutes') ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN studio_rate.until_time<now() THEN 1 ELSE studio_rate.count+1 END,until_time=CASE WHEN studio_rate.until_time<now() THEN now()+interval '10 minutes' ELSE studio_rate.until_time END RETURNING count`,
            [hash(value + path)],
          )
        ).rows[0].count;
        if (count > (value === ip ? 60 : 10))
          return fail("Too many attempts. Try again in ten minutes.", 429);
      }
      let id: string | undefined;
      if (path === "setup") {
        const key = process.env.STUDIO_SETUP_KEY;
        if (!key || key.length < 32 || b.code !== key)
          return fail("Invalid setup key", 403);
        id = (
          await q(
            `INSERT INTO studio_users(id,email,name,role,pass) VALUES('owner',$1,$2,'admin',$3) ON CONFLICT DO NOTHING RETURNING id`,
            [address, title.parse(b.name), await derive(pw)],
          )
        ).rows[0]?.id;
      } else if (path === "activate") {
        id = (
          await q(
            "UPDATE studio_users SET pass=$1,invite=null,deadline=null WHERE email=$2 AND invite=$3 AND deadline>now() AND active RETURNING id",
            [await derive(pw), address, hash(z.string().min(32).parse(b.code))],
          )
        ).rows[0]?.id;
      } else {
        const u = (
          await q(
            "SELECT id,pass FROM studio_users WHERE email=$1 AND active",
            [address],
          )
        ).rows[0];
        if (await matches(pw, u?.pass)) id = u.id;
      }
      if (!id) return fail("Check your credentials or invitation.", 401);
      const s = secret();
      await q(
        `INSERT INTO studio_sessions VALUES($1,$2,now()+interval '12 hours')`,
        [hash(s), id],
      );
      const r = json({ ok: true });
      r.cookies.set(cookie, s, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 43200,
      });
      return r;
    }
    const user = await session(q, token);
    if (!user) return fail("Sign in to continue.", 401);
    if (!write && path === "balance") {
      if (!["admin", "manager"].includes(user.role))
        return fail("Manager or admin required", 403);
      try {
        return json(await waveBalance());
      } catch {
        return fail("Balance unavailable", 502);
      }
    }
    const event = (msg: string) =>
      q("INSERT INTO studio_events(person,message) VALUES($1,$2)", [
        user.name,
        msg,
      ]);
    if (write && path === "push") {
      if (!["admin", "manager"].includes(user.role))
        return fail("Manager or admin required", 403);
      return json(await managePush(user.id, token, b));
    }
    if (write && path === "activity/delete") {
      if (user.id !== "owner")
        return fail("Only the Owner can delete activity.", 403);
      const parsed = z
        .object({
          ids: z
            .array(
              z
                .string()
                .regex(/^[1-9][0-9]{0,18}$/)
                .refine((s) => s.length < 19 || s <= "9223372036854775807"),
            )
            .min(1)
            .max(150),
        })
        .strict()
        .safeParse(b);
      if (!parsed.success) return fail("Select valid activity entries.");
      const result = await q(
        "UPDATE studio_events SET deleted_at=now() WHERE id=ANY($1::bigint[]) AND deleted_at IS NULL RETURNING id",
        [parsed.data.ids],
      );
      return json({ removed: result.rows.length });
    }
    if (write && path === "profile") {
      const result = z
        .object({
          name: z
            .string()
            .trim()
            .min(1)
            .max(60)
            .regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u),
        })
        .strict()
        .safeParse(b);
      if (!result.success)
        return fail("Enter a username of 1 to 60 characters.");
      const name = result.data.name;
      if (name !== user.name) {
        const change = await q(
          `WITH renamed AS (
          UPDATE studio_users SET name=$1 WHERE id=$2 AND active RETURNING id
        ) INSERT INTO studio_events(person,message)
          SELECT $3,$4 FROM renamed RETURNING id`,
          [name, user.id, user.name, "Changed username to " + name],
        );
        if (!change.rows.length) return fail("Sign in to continue.", 401);
      }
      return json({ name });
    }
    if (!write && path === "workspace") {
      const {
        rows: [board],
      } = await q(`
        SELECT content, version, ARRAY(SELECT path FROM studio_folders ORDER BY path) AS folders,(SELECT count(*)::int FROM creative_jobs WHERE state='Review') AS pending,
          ARRAY(SELECT row_to_json(u) FROM
            (SELECT id,email,name,role,active FROM studio_users ORDER BY name) u) AS team,
          ARRAY(SELECT row_to_json(f) FROM
            (SELECT id,name,folder,bytes,split_part(path,'.',-1) AS ext FROM studio_files WHERE ready ORDER BY folder,name) f) AS files,
          ARRAY(SELECT row_to_json(e) FROM
            (SELECT id::text AS event_id,created,person,message FROM studio_events WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 150) e) AS events
        FROM studio_board WHERE id=1`);
      return json({
        ...board.content,
        version: board.version,
        pending: board.pending,
        user,
        team: board.team,
        files: board.files,
        folders: board.folders,
        storage: !!process.env.BLOB_READ_WRITE_TOKEN,
        activityIds:
          user.id === "owner"
            ? board.events.map((e: { event_id: string }) => e.event_id)
            : undefined,
        log: board.events.map(
          (l: { created: string; person: string; message: string }) =>
            new Date(l.created).toLocaleString("en-MY", {
              timeZone: "Asia/Kuching",
            }) +
            " · " +
            l.person +
            " · " +
            l.message,
        ),
      });
    }
    const videoTester =
      user.role === "manager" && user.email === "aces8.bot@chatgpt.com";
    if (!write && path === "creative")
      return json({ ...(await desk()), videoTester });
    if (!write && (path.startsWith("download/") || path.startsWith("media/"))) {
      const inline = path.startsWith("media/");
      const file = (
        await q(
          "SELECT path,name,bytes FROM studio_files WHERE id=$1 AND ready",
          [path.split("/")[1]],
        )
      ).rows[0];
      if (!file) return fail("File missing", 404);
      const mime: Record<string, string> = {
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        png: "image/png",
        webp: "image/webp",
        mp4: "video/mp4",
        mov: "video/quicktime",
        webm: "video/webm",
        mp3: "audio/mpeg",
      };
      const mediaType = mime[file.path.split(".").pop()];
      if (inline && /^(video|audio)\//.test(mediaType))
        return await playback(
          file.path,
          Number(file.bytes),
          mediaType,
          req.headers.get("range"),
        );
      const blob = await get(file.path, { access: "private" });
      if (!blob?.stream) return fail("File unavailable", 404);
      if (inline) {
        const type = mediaType;
        if (!type) return fail("No preview", 415);
        if (
          req.nextUrl.searchParams.get("size") === "thumb" &&
          type.startsWith("image/") &&
          Number(file.bytes) <= 24000000
        ) {
          const sharp = (await import("sharp")).default;
          const input = Buffer.from(
            await new Response(blob.stream).arrayBuffer(),
          );
          const jpeg = await sharp(input, { limitInputPixels: 50000000 })
            .rotate()
            .resize(600, 750, { fit: "inside", withoutEnlargement: true })
            .webp({ quality: 81 })
            .toBuffer();
          return new Response(new Uint8Array(jpeg), {
            headers: {
              "Content-Type": "image/webp",
              "Cache-Control": "private,max-age=300",
              "X-Content-Type-Options": "nosniff",
              Vary: "Cookie",
            },
          });
        }
        return new Response(blob.stream, {
          headers: {
            "Content-Type": type,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private,no-store",
            "Content-Security-Policy": "default-src 'none'; sandbox",
          },
        });
      }
      return new Response(blob.stream, {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "application/octet-stream",
          "Content-Disposition":
            "attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (!write || user.role === "viewer") return fail("Read-only access", 403);
    if (path === "previews") {
      if (user.role !== "admin" && !videoTester)
        return fail("Admin required", 403);
      return json({ runs: await previewList(user.id) });
    }
    if (path === "models") return json({ ...(await catalog()), videoTester });
    if (path === "model-settings")
      return json(await settingsFor(z.string().parse(b.model)));
    if (
      path === "preview" ||
      path === "preview-status" ||
      path === "estimate"
    ) {
      if (user.role !== "admin" && !videoTester)
        return fail("Admin required", 403);
      const id = z.uuid().parse(b.id);
      if (path === "preview-status")
        return json(await checkPreview(user.id, id));
      if (videoTester && (b.kind !== "Video" || b.writer !== "none"))
        return fail("Video testing only", 403);
      const seed = previewBrief.parse({
        title: "Untitled preview",
        kind: b.kind,
        prompt: z.string().trim().min(3).max(2500).parse(b.prompt),
        channels: ["Instagram"],
        date: localDay() + "T18:00",
        file: "",
        caption: "",
        note: "",
      });
      if (
        videoTester &&
        (![
          "wavespeed-ai/wan-2.2/t2v-480p",
          "wavespeed-ai/wan-2.2/t2v-720p",
        ].includes(b.model) ||
          Number(b.settings?.duration ?? 5) !== 5)
      )
        return fail(
          "Video testing is limited to five-second Wan previews.",
          403,
        );
      const refs = z
        .array(z.string().min(1).max(50))
        .max(12)
        .parse(
          Array.isArray(b.reference)
            ? b.reference
            : b.reference
              ? [b.reference]
              : [],
        );
      const reference = refs.length ? [...new Set(refs)] : undefined;
      const settings = reference
        ? await withReference(
            user.id,
            reference,
            (await settingsFor(b.model)).schema,
            b.settings ?? {},
          )
        : b.settings;
      const context = z
        .object({
          title: z.string().max(180),
          caption: z.string().max(10000),
          date: z.string().max(16),
          channels: previewBrief.shape.channels.optional(),
        })
        .partial()
        .parse(b.context ?? {});
      if (JSON.stringify([b.settings, b.options]).length > 100000)
        throw new Notice("Settings too large.");
      if (path === "estimate") {
        const { cost, allowance } = await previewConfig(
          seed.kind,
          seed.prompt,
          b.model,
          b.writer,
          settings,
          b.options,
        );
        return json({ cost, allowance });
      }
      return json(
        await startPreview(
          user.id,
          id,
          seed,
          b.writer,
          b.model,
          settings,
          b.options,
          b.cost,
          { ...context, settings: b.settings, reference },
        ),
      );
    }
    if (path === "creative") {
      if (
        (b.action === "rules" ||
          (!videoTester && ["generate", "collect"].includes(b.action))) &&
        user.role !== "admin"
      )
        return fail("Admin required", 403);
      if (b.action === "generate")
        return json({
          message: await generate(
            z.string().parse(b.id),
            z.number().int().parse(b.rev),
            false,
            videoTester ? user.id : undefined,
          ),
        });
      if (b.action === "collect")
        return json({
          message: await collect(undefined, videoTester ? user.id : undefined),
        });
      const { message, enteredReview } = await editDesk(user, b);
      if (enteredReview) await notify("inbox", 1);
      return json({ message });
    }
    if (path === "member-role" || path === "delete-member") {
      if (user.role !== "admin") return fail("Administrator required", 403);
      const id = z.string().min(1).parse(b.id);
      if (id === "owner" || id === user.id)
        return fail("This account is protected", 403);
      const roles = z.enum(["admin", "manager", "viewer"]);
      const previous = roles.parse(b.previous);
      const next = path === "member-role" ? roles.parse(b.role) : null;
      return await transaction(async (db) => {
        const members = (
          await db(
            "SELECT id,email,role,active FROM studio_users WHERE id IN ($1,$2) ORDER BY id FOR UPDATE",
            [user.id, id],
          )
        ).rows;
        const actor = members.find((m) => m.id === user.id);
        if (!actor?.active || actor.role !== "admin")
          return fail("Administrator required", 403);
        const member = members.find((m) => m.id === id);
        if (!member || member.role !== previous || (next && !member.active))
          return fail("Membership changed. Refresh and try again.", 409);
        if (!next || next === "viewer")
          await db("DELETE FROM studio_push WHERE person=$1", [id]);
        if (next) {
          await db("UPDATE studio_users SET role=$1 WHERE id=$2", [next, id]);
        } else {
          await db("DELETE FROM studio_sessions WHERE person=$1", [id]);
          await db("DELETE FROM creative_test_runs WHERE person=$1", [id]);
          await db("UPDATE studio_files SET person='owner' WHERE person=$1", [
            id,
          ]);
          const board = (
            await db(
              "SELECT content,version FROM studio_board WHERE id=1 FOR UPDATE",
            )
          ).rows[0];
          let changed = false;
          for (const task of board.content.tasks) {
            if (task.owner === id) {
              delete task.owner;
              changed = true;
            }
          }
          if (changed) await update(db, board.version, board.content);
          await db("DELETE FROM studio_users WHERE id=$1", [id]);
        }
        await db("INSERT INTO studio_events(person,message) VALUES($1,$2)", [
          user.name,
          next
            ? `Changed ${member.email} from ${previous} to ${next}`
            : `Deleted team member ${member.email}`,
        ]);
        return json({ ok: true });
      });
    }
    if (path === "invite" || path === "disable") {
      if (user.role !== "admin") return fail("Administrator required", 403);
      const address = email.parse(b.email);
      if (path === "disable") {
        const disabled = await q(
          "UPDATE studio_users SET active=false,invite=null WHERE email=$1 AND id!='owner' AND id!=$2 RETURNING id",
          [address, user.id],
        );
        if (!disabled.rows.length)
          return fail("Cannot disable this account", 403);
        await q("DELETE FROM studio_push WHERE person=$1", [
          disabled.rows[0].id,
        ]);
        await q(
          "DELETE FROM studio_sessions WHERE person IN (SELECT id FROM studio_users WHERE NOT active)",
        );
        await event("Disabled " + address);
        return json({ ok: true });
      }
      const code = secret();
      const changed = await q(
        `INSERT INTO studio_users(id,email,name,role,invite,deadline) VALUES($1,$2,$3,$4,$5,now()+interval '24 hours') ON CONFLICT(email) DO UPDATE SET name=excluded.name,role=excluded.role,invite=excluded.invite,deadline=excluded.deadline,active=true,pass=null WHERE studio_users.id!='owner' AND (NOT studio_users.active OR studio_users.pass IS NULL) RETURNING id`,
        [
          randomUUID(),
          address,
          title.parse(b.name),
          z.enum(["admin", "manager", "viewer"]).parse(b.role),
          hash(code),
        ],
      );
      if (!changed.rows.length)
        return fail("This member already has access.", 409);
      await event("Invited " + address);
      return json({ code });
    }
    if (path === "workspace") {
      const content = records.parse(b);
      if (JSON.stringify(content).length > 2000000)
        return fail("Workspace is too large. Export a backup.");
      const previous = (
        await q("SELECT content,version FROM studio_board WHERE id=1")
      ).rows[0];
      if (previous.version !== b.version)
        return fail("Another member saved first. Refresh and retry.", 409);
      validateBoard(
        content.posts,
        previous.content.posts,
        user.role === "admin",
      );
      const version = await update(
        q,
        z.number().int().parse(b.version),
        content,
      );
      if (!version)
        return fail(
          "Another member saved first. Review the latest changes and retry.",
          409,
        );
      await event(title.parse(b.message));
      const prior = new Set(
        previous.content.posts
          .filter((p: { status: string }) => p.status === "In review")
          .map((p: { id: number }) => p.id),
      );
      await notify(
        "content",
        content.posts.filter(
          (p) => p.status === "In review" && !prior.has(p.id),
        ).length,
      );
      return json({ version });
    }
    if (path === "folder") {
      const name = z
        .string()
        .trim()
        .min(1)
        .max(150)
        .regex(/^[\p{L}\p{N} _-]+$/u)
        .parse(b.name);
      const parent = b.parent === "" ? "" : folder.parse(b.parent);
      const full = folder.parse(parent ? parent + "/" + name : name);
      const added = await q(
        "INSERT INTO studio_folders(path) VALUES($1) ON CONFLICT DO NOTHING RETURNING path",
        [full],
      );
      if (!added.rows.length) return fail("This folder already exists.", 409);
      return json({ folder: full });
    }
    if (path === "upload") {
      if (!process.env.BLOB_READ_WRITE_TOKEN)
        return fail("Connect a private Blob store first.");
      const id = randomUUID(),
        pathname =
          "studio/" +
          id +
          "." +
          z
            .enum([
              "mp4",
              "mov",
              "webm",
              "jpg",
              "jpeg",
              "png",
              "webp",
              "pdf",
              "mp3",
            ])
            .parse(b.ext);
      const clientToken = await generateClientTokenFromReadWriteToken({
        pathname,
        allowedContentTypes: types,
        maximumSizeInBytes: limit,
        validUntil: Date.now() + 3600000,
        addRandomSuffix: false,
        allowOverwrite: false,
      });
      await q(
        "INSERT INTO studio_files(id,person,path,name,folder) VALUES($1,$2,$3,$4,$5)",
        [id, user.id, pathname, title.parse(b.name), folder.parse(b.folder)],
      );
      return json({ id, pathname, clientToken });
    }
    if (path === "complete") {
      const f = (
        await q(
          "SELECT * FROM studio_files WHERE id=$1 AND person=$2 AND NOT ready",
          [b.id, user.id],
        )
      ).rows[0];
      if (!f) return fail("Unknown upload");
      const info = await head(f.path);
      if (
        !info.url.includes(".private.blob.vercel-storage.com/") ||
        info.size > limit
      )
        return fail("Check private storage settings.");
      await q("UPDATE studio_files SET ready=true,bytes=$1 WHERE id=$2", [
        info.size,
        f.id,
      ]);
      await event("Uploaded " + f.name);
      return json({ ok: true });
    }
    if (path === "move") {
      await q(
        "INSERT INTO studio_folders(path) SELECT folder FROM studio_files WHERE id=$1 AND ready ON CONFLICT DO NOTHING",
        [b.id],
      );
      await q(
        "UPDATE studio_files SET folder=$1,name=$2 WHERE id=$3 AND ready",
        [folder.parse(b.folder), title.parse(b.name), b.id],
      );
      await event("Organized file");
      return json({ ok: true });
    }
    return fail("Unknown route", 404);
  } catch (e) {
    if (e instanceof Notice) return fail(e.message);
    if (e instanceof z.ZodError)
      return fail(
        "Check " + e.issues[0].path.join(".") + " " + e.issues[0].message,
      );
    return fail(
      "Service unavailable. Check database and storage settings.",
      503,
    );
  }
}
export { route as GET, route as POST };
