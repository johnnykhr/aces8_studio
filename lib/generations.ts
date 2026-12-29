import type { Query } from "./database";
import { brief, localDay, type Candidate, mediaKind } from "./creative";

// A personal run only becomes a shared job when the creator submits it.
export async function generations(db: Query, person: string, run?: string) {
  const { rows } = await db(
    `SELECT r.id,r.started,r.status,r.model,p.context,p.copy,
 f.path,s.state,s.rev,s.note FROM creative_runs r
 LEFT JOIN studio_previews p ON p.run=r.id
 LEFT JOIN studio_files f ON f.id=r.id AND f.ready
 LEFT JOIN studio_preview_state s ON s.run=r.id
 WHERE r.job=$1 AND ($2::text IS NULL OR r.id=$2)
 AND COALESCE(s.state,'Open') NOT IN ('Deleted','Submitted')
 AND NOT EXISTS(SELECT 1 FROM creative_jobs j WHERE j.brief->>'file'=r.id)
 AND NOT EXISTS(SELECT 1 FROM studio_board b CROSS JOIN LATERAL jsonb_array_elements(b.content->'posts') AS post WHERE post->>'file'=r.id)
 ORDER BY r.started DESC`,
    ["preview:" + person, run ?? null],
  );
  return rows.map(({ path, state, rev, note, ...r }) => {
    const c = r.context ?? {},
      copy = r.copy ?? {};
    const waiting = ["Submitting", "Pending"].includes(r.status);
    const ready = r.status === "Complete" && path;
    const ref = c.reference;
    const candidate: Candidate = {
      id: "preview:" + r.id,
      preview: r.id,
      day: new Date(+new Date(r.started) + 28800000).toISOString().slice(0, 10),
      created: r.started,
      rev: rev ?? 0,
      postid: null,
      issue: "",
      state:
        state === "Rejected"
          ? "Rejected"
          : waiting
            ? "Generating"
            : ready
              ? "Review"
              : "Failed",
      kind:
        mediaKind(path || "") ||
        c.kind ||
        (/Video|t2v/.test(r.model) ? "Video" : "Image"),
      file: ready ? r.id : "",
      title:
        c.title?.trim() ||
        copy.title?.trim() ||
        c.prompt?.slice(0, 90) ||
        r.model.slice(0, 150),
      caption: c.caption?.trim() ? c.caption : copy.caption || "",
      prompt: c.prompt || copy.prompt || "Generated media",
      note: note || "",
      channels: c.channels ?? ["Instagram", "Facebook"],
      references: Array.isArray(ref) ? ref : ref ? [ref] : [],
      date: brief.shape.date.safeParse(c.date).success
        ? c.date
        : localDay(3) + "T18:00",
    };
    return { ...r, candidate };
  });
}
