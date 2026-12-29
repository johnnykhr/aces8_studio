import { Trash2 } from "lucide-react";
import { Composer, assetKind } from "./Composer";

import { useDialog } from "./StudioDialogs";
import { Data, Post, metrics } from "../lib/model";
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
  const media = assetKind(data.files.find((f) => f.id === p.file));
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
          {media === "Video" ? (
            <video
              className="preview"
              controls
              playsInline
              src={"/api/media/" + p.file}
            />
          ) : (
            <img
              className="preview"
              src={media === "Image" ? "/api/media/" + p.file : art(p)}
              alt="Post cover"
            />
          )}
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
            {edit && p.status === "In review" && (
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
              aria-label="Delete post"
              title="Delete post"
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
              <Trash2 size={16} />
            </button>
          )}
        </>
      ) : (
        <Composer data={data} post={p} cancel={close} busy={busy} save={save} />
      )}
    </>
  );
}
