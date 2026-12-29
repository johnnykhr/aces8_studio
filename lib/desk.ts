import { generations } from "./generations";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  brief,
  cap,
  counted,
  defaults,
  localDay,
  mediaKind,
  monthCount,
  plan,
  settings,
  setupIssue,
  type Rules,
} from "./creative";
import { post, type Post, type User } from "./model";
import { query, transaction, type Query } from "./database";
export class Notice extends Error {}
export async function config(db: Query, lock = false) {
  const row = (
    await db(
      "SELECT * FROM creative_rules WHERE id=1" + (lock ? " FOR UPDATE" : ""),
    )
  ).rows[0];
  return { rules: (row.settings || defaults) as Rules, version: row.version };
}
export async function desk() {
  const [rules, items, runs] = await Promise.all([
    config(query),
    query(
      "SELECT id,day,created_at AS created,slot,rev,state,issue,postid,brief,EXISTS(SELECT 1 FROM creative_runs r WHERE r.id=creative_jobs.brief->>'file' AND r.status='Complete') AS generated FROM creative_jobs WHERE state<>'Deleted' ORDER BY day DESC,slot NULLS FIRST,created_at DESC NULLS LAST,id",
    ),
    query(
      "SELECT day,model,cost,status,job FROM creative_runs ORDER BY started DESC LIMIT 3000",
    ),
  ]);
  return {
    ...rules,
    items: items.rows.map(({ brief, ...item }) => ({
      ...brief,
      ...item,
      postid: Number(item.postid) || null,
    })),
    runs: runs.rows,
    key: !!process.env.WAVESPEED_API_KEY,
    cron: !!process.env.CRON_SECRET,
  };
}
export function validateBoard(posts: Post[], old: Post[], admin: boolean) {
  const prev = new Map(old.map((p) => [p.id, p]));
  if (new Set(posts.map((p) => p.id)).size !== posts.length)
    throw new Notice("Duplicate post IDs.");
  const signature = (p: Post) =>
    JSON.stringify([
      p.title,
      p.caption,
      p.channels,
      p.date,
      p.file,
      p.drive,
      p.Instagram,
      p.Facebook,
      p.YouTube,
      p.yt,
      p.art,
    ]);
  for (const p of posts) {
    const before = prev.get(p.id);
    if (
      !admin &&
      counted(p) &&
      (!before ||
        (!counted(before) &&
          !(before.status === "In review" && p.status === "Approved")) ||
        signature(before) !== signature(p))
    )
      throw new Notice(
        "Submit new or edited posts for review before approval.",
      );
    if (counted(p) && !p.date && (!before || !counted(before) || before.date))
      throw new Notice("Select a calendar date before approval.");
  }
  if (
    !admin &&
    old.some(
      (p) => counted(p) && !posts.some((v) => v.id === p.id && counted(v)),
    )
  )
    throw new Notice("Only owners and admins can withdraw approved content.");
  for (const month of new Set(
    posts.filter(counted).map((p) => p.date.slice(0, 7)),
  )) {
    if (monthCount(posts, month) > Math.max(cap, monthCount(old, month)))
      throw new Notice("30 pieces already allocated. Pick a different month.");
  }
}
export async function batch(db: Query, r: Rules) {
  const day = localDay(),
    jobs = plan(day, r);
  const rows = await db(
    `INSERT INTO creative_jobs(id,day,slot,brief,state) SELECT gen_random_uuid()::text,$1,ord::int,entry,'Draft' FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS b(entry,ord) ON CONFLICT(day,slot) DO NOTHING RETURNING id`,
    [day, JSON.stringify(jobs)],
  );
  return rows.rows.length;
}
export async function editDesk(user: User, b: any) {
  const admin = user.role === "admin";
  let enteredReview = false;
  const message = await transaction(async (db) => {
    const { rules, version } = await config(db, true);
    const event = (msg: string) =>
      db("INSERT INTO studio_events(person,message) VALUES($1,$2)", [
        user.name,
        msg,
      ]);
    async function apply(b: any): Promise<string> {
      if (b.action === "rules") {
        if (!admin) throw new Notice("Admin required.");
        if (b.version !== version)
          throw new Notice("Settings changed. Refresh first.");
        const r = settings.parse(b.rules);
        const issue = setupIssue(
          !!process.env.WAVESPEED_API_KEY,
          !!process.env.BLOB_READ_WRITE_TOKEN,
          { cron: !!process.env.CRON_SECRET, budget: r.budget },
        );
        if (r.active && issue) throw new Notice(issue);
        await db(
          "UPDATE creative_rules SET version=version+1,settings=$1 WHERE id=1",
          [JSON.stringify(r)],
        );
        await event("Updated creative settings");
        return "Settings saved.";
      }
      if (b.action === "plan") {
        const n = await batch(db, rules);
        if (n) await event("Planned " + n + " creative briefs");
        return n
          ? n + " new briefs ready in Contents."
          : "Today’s daily briefs already exist.";
      }
      if (b.action === "place") {
        if (!admin && user.role !== "manager")
          throw new Notice("Manager access required.");
        const date = brief.shape.date.parse(b.date);
        if (Date.parse(date + "+08:00") <= Date.now())
          throw new Notice(
            "Choose a future time. Click the card to adjust its time.",
          );
        const row = (
          await db(
            "SELECT version,content FROM studio_board WHERE id=1 FOR UPDATE",
          )
        ).rows[0];
        let target;
        if (b.postId != null) {
          target = row.content.posts.find((p: Post) => p.id === b.postId);
          if (
            !target ||
            target.status !== "In review" ||
            row.version !== b.version
          )
            throw new Notice("Post changed. Refresh and retry.");
        } else {
          const job = (
            await db(
              "SELECT brief,rev,state FROM creative_jobs WHERE id=$1 FOR UPDATE",
              [z.string().parse(b.id)],
            )
          ).rows[0];
          if (!job || job.rev !== b.rev || job.state !== "Review")
            throw new Notice("Content changed. Refresh and retry.");
          target = job.brief;
        }
        if (date.slice(11) !== (target.date?.slice(11) || "18:00"))
          throw new Notice("Click the card to change its time.");
        target.date = date;
        target.placed = true;
        if (b.postId != null)
          await db(
            "UPDATE studio_board SET version=version+1,content=$1 WHERE id=1",
            [JSON.stringify(row.content)],
          );
        else
          await db("UPDATE creative_jobs SET brief=$1,rev=rev+1 WHERE id=$2", [
            JSON.stringify(target),
            b.id,
          ]);
        await event("Planned · " + target.title + " · " + date + " MYT");
        return (
          "Planned for " + date.replace("T", " ") + " MYT · Awaiting approval"
        );
      }
      if (
        b.action === "reschedule" ||
        b.action === "schedulePost" ||
        b.action === "placeApproved"
      ) {
        if (!admin && user.role !== "manager")
          throw new Notice("Manager access required.");
        const date = brief.shape.date.parse(b.date);
        if (Date.parse(date + "+08:00") <= Date.now())
          throw new Notice("Choose a future time in Malaysia.");
        const row = (
          await db(
            "SELECT version,content FROM studio_board WHERE id=1 FOR UPDATE",
          )
        ).rows[0];
        const posts: Post[] = row.content.posts;
        const target = posts.find((p) => p.id === b.postId);
        if (row.version !== b.version || !target)
          throw new Notice("Calendar changed. Refresh first.");
        if (b.action === "placeApproved") {
          if (
            target.status !== "Approved" ||
            target.date.slice(11) !== date.slice(11)
          )
            throw new Notice("Approved post changed. Refresh and retry.");
        } else if (b.action === "schedulePost") {
          if (
            !["In review", "Approved"].includes(target.status) ||
            !target.file ||
            !target.caption.trim() ||
            b.checked !== true
          )
            throw new Notice("Review the post with media and caption first.");
          const file = (
            await db("SELECT path FROM studio_files WHERE ready AND id=$1", [
              target.file,
            ])
          ).rows[0];
          if (
            !file ||
            !mediaKind(file.path) ||
            (target.channels.includes("YouTube") &&
              mediaKind(file.path) !== "Video")
          )
            throw new Notice("Check the media for the selected channels.");
        } else if (target.status !== "Scheduled")
          throw new Notice("Only scheduled posts can be moved.");
        const others = posts.filter((p) => p.id !== target.id);
        if (monthCount(others, date.slice(0, 7)) >= cap)
          throw new Notice("This month is full. Choose a different month.");
        if (
          others.some(
            (p) =>
              p.date === date &&
              p.channels.some((c) => target.channels.includes(c)),
          )
        )
          throw new Notice("That time is already booked. Choose another time.");
        target.date = date;
        target.status = "Scheduled";
        delete target.placed;
        await db(
          "UPDATE studio_board SET version=version+1,content=$1 WHERE id=1",
          [JSON.stringify(row.content)],
        );
        await db(
          "UPDATE creative_jobs SET brief=jsonb_set(brief,'{date}',to_jsonb($1::text)),rev=rev+1 WHERE postid=$2 AND state='Approved'",
          [date, target.id],
        );
        await event("Scheduled · " + target.title + " · " + date + " MYT");
        return "Schedule saved · " + date.replace("T", " ") + " MYT";
      }
      const action = z
        .enum(["save", "delete", "reject", "restore", "approve"])
        .parse(b.action);
      let source;
      if (typeof b.id === "string" && b.id.startsWith("preview:")) {
        if (!admin && user.role !== "manager")
          throw new Notice("Manager access required.");
        const run = z.uuid().parse(b.id.slice(8));
        source = (await generations(db, user.id, run))[0]?.candidate;
        if (!source || source.rev !== b.rev || source.state === "Generating")
          throw new Notice(
            "Generation unavailable or changed. Refresh and try again.",
          );
        if (
          (action === "restore" && source.state !== "Rejected") ||
          (action === "reject" && source.state === "Rejected")
        )
          throw new Notice("Generation already updated.");
        const state =
          action === "delete"
            ? "Deleted"
            : action === "reject"
              ? "Rejected"
              : action === "restore"
                ? "Open"
                : "Submitted";
        await db(
          "INSERT INTO studio_preview_state(run,state,rev,note) VALUES($1,$2,$3,$4) ON CONFLICT(run) DO UPDATE SET state=excluded.state,rev=excluded.rev,note=excluded.note",
          [
            run,
            state,
            source.rev + 1,
            z
              .string()
              .max(500)
              .parse(b.note ?? ""),
          ],
        );
        if (state !== "Submitted") {
          await event(
            state === "Open"
              ? "Restored a personal generation"
              : state + " a personal generation",
          );
          return state === "Deleted"
            ? "Generation removed from Contents. Media retained."
            : state === "Open"
              ? "Generation restored."
              : "Generation rejected.";
        }
        if (action === "approve" && source.caption.length > 4000)
          throw new Notice("Shorten this caption to 4,000 characters first.");
      }
      const current = source
        ? { state: source.state, brief: source, rev: source.rev }
        : b.id
          ? (
              await db("SELECT * FROM creative_jobs WHERE id=$1 FOR UPDATE", [
                z.string().parse(b.id),
              ])
            ).rows[0]
          : null;
      if (b.id && (!current || current.rev !== b.rev))
        throw new Notice("This candidate changed. Refresh and try again.");
      if (
        (!current && action !== "save") ||
        ["Generating", "Approved", "Deleted"].includes(current?.state)
      )
        throw new Notice("This item is locked.");
      if (action === "delete") {
        if (
          (!admin && user.role !== "manager") ||
          (!["Draft", "Rejected"].includes(current.state) &&
            !(
              current.state === "Review" &&
              (
                await db(
                  "SELECT 1 FROM creative_runs WHERE id=$1 AND status='Complete'",
                  [current.brief.file],
                )
              ).rows.length
            ))
        )
          throw new Notice(
            "Only drafts, rejected content and unapproved generations can be removed.",
          );
        await db(
          "UPDATE creative_jobs SET state='Deleted',rev=rev+1 WHERE id=$1",
          [current.id],
        );
        await event("Deleted " + current.state + " · " + current.brief.title);
        return "Content removed. Media kept in the library.";
      }
      const value = brief.parse(action === "save" ? b.brief : current.brief);
      if (
        action === "save" &&
        current?.brief.placed &&
        current.brief.date !== value.date
      )
        delete value.placed;
      if (value.file) {
        const f = (
          await db("SELECT path FROM studio_files WHERE ready AND id=$1", [
            value.file,
          ])
        ).rows[0];
        if (!f || mediaKind(f.path) !== value.kind)
          throw new Notice(
            "Choose a matching image or video from the media library.",
          );
      }
      let state = value.file ? "Review" : "Draft";
      let postid: number | null = null;
      if (action === "reject") {
        state = "Rejected";
        value.note = z
          .string()
          .max(500)
          .parse(b.note || "");
      }
      if (action === "approve") {
        if (
          (!admin && user.role !== "manager") ||
          b.checked !== true ||
          current.state !== "Review" ||
          !value.file ||
          !value.caption.trim()
        )
          throw new Notice(
            "Review, media, caption and clearance are required.",
          );
        const slot = brief.shape.date.safeParse(b.date);
        if (!slot.success)
          throw new Notice("Choose a valid date and time in Malaysia.");
        value.date = slot.data;
        if (value.kind === "Image" && value.channels.includes("YouTube"))
          throw new Notice("Choose video for YouTube.");
        if (Date.parse(value.date + "+08:00") <= Date.now())
          throw new Notice("Set a future time in Malaysia.");
        const board = (
          await db("SELECT content FROM studio_board WHERE id=1 FOR UPDATE")
        ).rows[0].content;
        if (monthCount(board.posts, value.date.slice(0, 7)) >= cap)
          throw new Notice("This month is full. Choose a different month.");
        if (
          board.posts.some(
            (p: Post) =>
              p.date === value.date &&
              p.channels.some((c) => value.channels.includes(c)),
          )
        )
          throw new Notice("That time is already booked. Choose another time.");
        postid = Date.now();
        while (board.posts.some((p: Post) => p.id === postid)) postid++;
        board.posts.push(
          post.parse({ ...value, id: postid, status: "Scheduled" }),
        );
        if (JSON.stringify(board).length > 2000000)
          throw new Notice("Board is full. Export a backup first.");
        await db(
          "UPDATE studio_board SET version=version+1,content=$1 WHERE id=1",
          [JSON.stringify(board)],
        );
        state = "Approved";
      }
      if (source) {
        await db(
          "INSERT INTO creative_jobs(id,day,brief,state,postid,created_at) VALUES($1,$2,$3,$4,$5,$6)",
          [
            randomUUID(),
            source.day,
            JSON.stringify(value),
            state,
            postid,
            source.created,
          ],
        );
      } else if (current)
        await db(
          "UPDATE creative_jobs SET brief=$1,state=$2,rev=rev+1,issue='',postid=$3 WHERE id=$4",
          [JSON.stringify(value), state, postid, current.id],
        );
      else
        await db(
          "INSERT INTO creative_jobs(id,day,brief,state) VALUES($1,$2,$3,$4)",
          [randomUUID(), localDay(), JSON.stringify(value), state],
        );
      if (state === "Review" && (source || current?.state !== "Review"))
        enteredReview = true;
      await event(state + " · " + value.title);
      return state === "Approved"
        ? "Added to the Studio calendar. Publishing is manual."
        : state === "Review"
          ? "Sent to Contents for review."
          : state + " saved.";
    }
    if (b.action !== "bulk") return apply(b);
    if (!admin && user.role !== "manager")
      throw new Notice("Manager access required.");
    const op = z.enum(["delete", "reject", "approve"]).parse(b.operation);
    const rows = z
      .array(
        z.object({
          id: z.string().min(1).max(80),
          rev: z.number().int().nonnegative(),
          date: z.string().optional(),
        }),
      )
      .min(1)
      .max(100)
      .parse(b.rows);
    if (new Set(rows.map((i) => i.id)).size !== rows.length)
      throw new Notice("Duplicate selection.");
    for (const [index, row] of rows.entries()) {
      try {
        await apply({ ...row, action: op, checked: b.checked, note: b.note });
      } catch (e) {
        if (e instanceof Notice)
          throw new Notice(
            "Nothing changed. Item " + (index + 1) + " · " + e.message,
          );
        throw e;
      }
    }
    return (
      rows.length +
      " selected · " +
      {
        approve: "Approved and scheduled",
        reject: "Rejected",
        delete: "Removed from Contents",
      }[op]
    );
  });
  return { message, enteredReview };
}
