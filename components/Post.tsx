import { locationLabel } from "../lib/folders";
import { useDialog } from "./StudioDialogs";
import { Data, Post, channels, stages, metrics } from "../lib/model";
import { useState } from "react";
export const art = (p: Post) =>
  p.art !== "" ? "/" + p.art + ".webp" : "/aces8-studio-favicon.webp";
export const fmt = (s: string) =>
  s
    ? new Date(s).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Undated";
export function Editor({
  p,
  data,
  save,
  close,
  busy,
}: {
  p: Post;
  data: Data;
  save: (p: Post | null) => void;
  close: () => void;
  busy: boolean;
}) {
  const showDialog = useDialog();
  const [preview, set] = useState(!!p.id);
  const edit = data.user.role !== "viewer";
  return (
    <>
      <div className="row between">
        <h2>{preview ? p.title : p.id ? "Edit post" : "New post"}</h2>
        <button aria-label="Close" onClick={close}>
          ✕
        </button>
      </div>
      {preview ? (
        <>
          <p>
            {p.status} · {fmt(p.date)} · MYT
          </p>
          <img className="preview" src={art(p)} alt="Post cover" />
          {p.channels.map((c) => {
            const text =
              (c === "YouTube" ? (p.yt || p.title) + "\n" : "") +
              (p[c] || p.caption);
            return (
              <div key={c} className="item">
                <div className="grow">
                  <b>{c}</b>
                  <p style={{ whiteSpace: "pre-wrap" }}>{text}</p>
                </div>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(text);
                    } catch {
                      showDialog({
                        kind: "copy",
                        title: "Copy caption",
                        message:
                          "Automatic copying is unavailable. Copy the selected text below.",
                        text,
                        action: "Done",
                      });
                    }
                  }}
                >
                  Copy
                </button>
              </div>
            );
          })}
          <div className="actions">
            {edit && (
              <button className="primary" onClick={() => set(false)}>
                Edit post
              </button>
            )}
            {edit && data.user.role === "admin" && p.status === "In review" && (
              <button
                disabled={busy}
                onClick={() => save({ ...p, status: "Approved" })}
              >
                Approve
              </button>
            )}
            {p.file && <a href={"/api/download/" + p.file}>Download media</a>}
            {p.drive && (
              <a target="_blank" href={p.drive}>
                Drive file ↗
              </a>
            )}
            {p.url && (
              <a href={p.url} target="_blank">
                Published post ↗
              </a>
            )}
            <a target="_blank" href="https://business.facebook.com/">
              Meta Business Suite ↗
            </a>
            <a target="_blank" href="https://studio.youtube.com/">
              YouTube Studio ↗
            </a>
          </div>
          {p.status === "Published" && (
            <>
              {p.history.map((h, i) => (
                <p key={i}>
                  {Object.entries(h)
                    .map(([k, v]) => k + " " + v)
                    .join(" · ")}
                </p>
              ))}
              {edit && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save({
                      ...p,
                      history: [
                        ...p.history,
                        {
                          date: new Date().toISOString(),
                          ...(Object.fromEntries(
                            new FormData(e.currentTarget),
                          ) as Record<string, string>),
                        },
                      ],
                    });
                  }}
                >
                  <div className="pair">
                    {metrics.map((m) => (
                      <label key={m}>
                        {m}
                        <input
                          name={m}
                          required
                          type="number"
                          min="0"
                          step="any"
                          max={m.includes("%") ? 100 : undefined}
                          defaultValue={p.history.at(-1)?.[m]}
                        />
                      </label>
                    ))}
                  </div>
                  <button disabled={busy}>Save snapshot</button>
                </form>
              )}
            </>
          )}
          {edit && (
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                showDialog({
                  kind: "remove",
                  title: "Delete post?",
                  message: `“${p.title}” will be deleted for everyone in this workspace.`,
                  action: "Delete post",
                  accept: () => save(null),
                })
              }
            >
              Delete post
            </button>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (!f.getAll("channels").length)
              return showDialog({
                kind: "notice",
                title: "Choose a channel",
                message: "Select at least one channel before saving your post.",
                action: "Back to post",
              });
            save({
              ...p,
              ...Object.fromEntries(f),
              channels: f.getAll("channels") as Post["channels"],
              id: p.id || Date.now(),
            });
          }}
        >
          <label>
            Title
            <input
              name="title"
              defaultValue={p.title}
              required
              maxLength={180}
            />
          </label>
          <div className="row">
            {channels.map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  name="channels"
                  defaultChecked={p.channels.includes(c)}
                  value={c}
                />{" "}
                {c}
              </label>
            ))}
          </div>
          <div className="pair">
            <label>
              Planned time · MYT
              <input type="datetime-local" name="date" defaultValue={p.date} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={p.status}>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <p>Confirm scheduling in Meta or YouTube before marking Scheduled.</p>
          <label>
            Caption and hashtags
            <textarea name="caption" defaultValue={p.caption} />
          </label>
          <details>
            <summary>Customize by channel</summary>
            {channels.map((c) => (
              <label key={c}>
                {c}
                <textarea name={c} defaultValue={p[c]} />
              </label>
            ))}
            <label>
              YouTube title
              <input name="yt" defaultValue={p.yt} />
            </label>
          </details>
          <label>
            Shared media
            <select name="file" defaultValue={p.file}>
              <option value="">No attachment</option>
              {data.files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {locationLabel(f.folder)}
                </option>
              ))}
            </select>
          </label>
          <div className="pair">
            <label>
              Campaign
              <input name="campaign" defaultValue={p.campaign} />
            </label>
            <label>
              Cover
              <select name="art" defaultValue={p.art}>
                {[
                  "Brand logo",
                  "Car meet",
                  "Private jet",
                  "Nightclub",
                  "Beach club",
                ].map((s, i) => (
                  <option key={s} value={i ? String(i - 1) : ""}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Google Drive link
            <input
              name="drive"
              type="url"
              pattern="https://.*"
              defaultValue={p.drive}
            />
          </label>
          <label>
            Published link
            <input
              name="url"
              type="url"
              pattern="https://.*"
              defaultValue={p.url}
            />
          </label>
          <button className="primary" disabled={busy}>
            Save post
          </button>
        </form>
      )}
    </>
  );
}
