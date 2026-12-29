import { useRef, useState } from "react";
import { put } from "@vercel/blob/client";
import {
  CalendarDays,
  Check,
  CloudUpload,
  Images,
  ImageIcon,
  Video,
  X,
  Sparkles,
  ChevronDown,
  Film,
} from "lucide-react";
import { api } from "../lib/client";
import {
  type Data,
  type Post,
  type Asset,
  channels,
  stages,
} from "../lib/model";
import { type Brief, type Candidate, mediaKind } from "../lib/creative";
import { locationLabel } from "../lib/folders";

export const assetKind = (asset?: Asset) =>
  mediaKind(asset?.ext ? "media." + asset.ext : (asset?.name ?? ""));
type Channel = (typeof channels)[number];
type Props = { data: Data; cancel?: () => void; busy?: boolean } & (
  | { post: Post; save: (post: Post) => void; brief?: never }
  | {
      brief: Brief;
      items: Candidate[];
      save: (brief: Brief) => void;
      post?: never;
    }
);
function Network({ name }: { name: Channel }) {
  return (
    <span className={"cpLogo " + name} aria-hidden="true">
      {name === "Instagram" ? (
        <svg
          width="16"
          height="16"
          viewBox="0 0 20 20"
          fill="none"
          stroke="white"
          strokeWidth="1.8"
        >
          <rect x="2" y="2" width="16" height="16" rx="5" />
          <circle cx="10" cy="10" r="3.8" />
          <circle cx="15" cy="5" r=".55" />
        </svg>
      ) : name === "Facebook" ? (
        "f"
      ) : (
        "▶"
      )}
    </span>
  );
}
export function Composer(props: Props) {
  const { data, post, brief, cancel, busy } = props;
  const start = post ?? brief!;
  const [title, setTitle] = useState(start.title),
    [caption, setCaption] = useState(start.caption),
    [selected, select] = useState<Channel[]>(start.channels),
    [file, attach] = useState(start.file),
    [kind, format] = useState<Brief["kind"]>(brief?.kind ?? "Image"),
    [status, stage] = useState(post?.status ?? "Draft"),
    [date, plan] = useState(start.date),
    [prompt, describe] = useState(brief?.prompt ?? ""),
    [note, annotate] = useState(brief?.note ?? ""),
    [library, browse] = useState(false),
    [query, search] = useState(""),
    [added, add] = useState<Asset[]>([]),
    [progress, track] = useState<number | null>(null),
    [error, report] = useState(""),
    [drag, hover] = useState(false),
    [custom, customize] = useState<Partial<Record<Channel, string>>>({
      Instagram: post?.Instagram,
      Facebook: post?.Facebook,
      YouTube: post?.YouTube,
    }),
    [yt, videoTitle] = useState(post?.yt ?? ""),
    [active, focus] = useState<Channel | "All">("All");
  const picker = useRef<HTMLInputElement>(null);
  const files = [
    ...added.filter((a) => !data.files.some((f) => f.id === a.id)),
    ...data.files,
  ];
  const asset = files.find((f) => f.id === file);
  const source = "/api/media/" + encodeURIComponent(file);
  const video = asset ? assetKind(asset) === "Video" : kind === "Video";
  const writing =
    active !== "All" && selected.includes(active) ? active : "All";
  const text = writing === "All" ? caption : (custom[writing] ?? "");
  const limit = post ? 10000 : 4000;
  const uploading = progress !== null;
  const available = files.filter(
    (f) =>
      assetKind(f) &&
      (!brief || assetKind(f) === kind) &&
      (f.name + " " + f.folder)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const uses =
    props.brief && file
      ? props.items.filter(
          (i) => i.file === file && i.id !== (brief as Candidate).id,
        )
      : [];
  function choose(f: Asset) {
    attach(f.id);
    browse(false);
    report("");
    search("");
    if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, "").slice(0, 180));
  }
  async function upload(list: FileList) {
    if (!list.length || uploading) return;
    const f = list[0],
      type = mediaKind(f.name);
    if (!data.storage) return report("Private storage is unavailable.");
    if (list.length !== 1 || !type || !f.size || f.size > 512 * 1024 * 1024)
      return report(
        "Choose one JPG, PNG, WebP, MP4, MOV or WebM file up to 512 MB.",
      );
    if (brief && type !== kind)
      return report("Switch to " + type + " before uploading this file.");
    track(0);
    report("");
    browse(false);
    try {
      const folder = "Studio uploads",
        name = f.name;
      const { id, pathname, clientToken } = await api("upload", {
        name,
        folder,
        ext: name.split(".").pop()?.toLowerCase(),
      });
      await put(pathname, f, {
        token: clientToken,
        access: "private",
        multipart: f.size > 5 * 1024 * 1024,
        onUploadProgress: (p) => track(Math.round(p.percentage)),
      });
      await api("complete", { id });
      const uploaded = {
        id,
        name,
        folder,
        bytes: f.size,
        ext: name.split(".").pop()!,
      };
      add((old) => [uploaded, ...old]);
      attach(id);
      setTitle((old) =>
        old.trim() ? old : name.replace(/\.[^.]+$/, "").slice(0, 180),
      );
    } catch (e) {
      report(String(e));
    } finally {
      track(null);
    }
  }
  const action = brief
    ? file
      ? "Send to approval"
      : "Save brief"
    : status === "Draft"
      ? "Save draft"
      : status === "In review"
        ? "Send for review"
        : "Save post";
  return (
    <form
      className="cp"
      onSubmit={(e) => {
        e.preventDefault();
        if (uploading || !selected.length || !title.trim()) return;
        const common = {
          title: title.trim(),
          channels: selected,
          caption,
          file,
          date,
        };
        if (props.post)
          props.save({
            ...props.post,
            ...Object.fromEntries(new FormData(e.currentTarget)),
            ...common,
            ...custom,
            yt,
            status,
            id: props.post.id || Date.now(),
          });
        else props.save({ ...props.brief, ...common, kind, note, prompt });
      }}
    >
      <div className="cpGrid">
        <section className="cpMedia">
          <div className="cpLine">
            <strong>Media</strong>
            {brief && (
              <div className="cpSwitch">
                {(["Image", "Video"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={uploading}
                    aria-pressed={kind === k}
                    onClick={() => {
                      if (k === kind) return;
                      format(k);
                      attach("");
                      report("");
                      select(
                        k === "Image"
                          ? selected.filter((c) => c !== "YouTube")
                          : [...new Set<Channel>([...selected, "YouTube"])],
                      );
                    }}
                  >
                    {k === "Image" ? <ImageIcon /> : <Video />}
                    {k}
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            ref={picker}
            hidden
            type="file"
            accept={
              brief
                ? kind === "Video"
                  ? ".mp4,.webm,.mov"
                  : ".jpg,.jpeg,.webp,.png"
                : ".jpg,.jpeg,.webp,.png,.mp4,.webm,.mov"
            }
            onChange={(e) => {
              if (e.target.files) void upload(e.target.files);
              e.target.value = "";
            }}
          />
          <div
            className={
              "cpDrop" + (file ? " hasMedia" : "") + (drag ? " dragging" : "")
            }
            onDragOver={(e) => {
              e.preventDefault();
              hover(true);
            }}
            onDragLeave={() => hover(false)}
            onDrop={(e) => {
              e.preventDefault();
              hover(false);
              void upload(e.dataTransfer.files);
            }}
          >
            {uploading ? (
              <div role="status">
                Uploading · {progress}%<progress max="100" value={progress!} />
              </div>
            ) : file ? (
              <>
                {video ? (
                  <video controls playsInline preload="metadata" src={source} />
                ) : asset && !assetKind(asset) ? (
                  <a href={"/api/download/" + file}>{asset.name}</a>
                ) : (
                  <img alt={asset?.name || "Selected media"} src={source} />
                )}
                <button
                  type="button"
                  aria-label="Remove attachment"
                  onClick={() => attach("")}
                >
                  <X />
                </button>
              </>
            ) : (
              <>
                <span className="cpUpload">
                  <CloudUpload />
                </span>
                <strong>
                  {brief
                    ? kind === "Video"
                      ? "Add a video"
                      : "Add a photo"
                    : "Add a photo or video"}
                </strong>
                <small>
                  {data.storage
                    ? "Drag and drop or upload from your device"
                    : "Choose a file from your library"}
                </small>
                {data.storage && (
                  <button
                    className="primary"
                    type="button"
                    onClick={() => picker.current?.click()}
                  >
                    Upload media
                  </button>
                )}
                <small>
                  {!brief
                    ? "JPG, PNG, WebP, MP4, MOV, WebM"
                    : kind === "Image"
                      ? "JPG, PNG, WebP"
                      : "MP4, MOV, WebM"}{" "}
                  · 512 MB max
                </small>
              </>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {file && (
            <small className="cpName">{asset?.name || "Attached media"}</small>
          )}
          <div className="cpTools">
            <button
              type="button"
              disabled={uploading}
              aria-expanded={library}
              onClick={() => browse(!library)}
            >
              <Images /> Media library <ChevronDown />
            </button>
            {file && data.storage && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => picker.current?.click()}
              >
                Replace
              </button>
            )}
          </div>
          {library && (
            <div className="cpPicker">
              <input
                aria-label="Search media"
                placeholder="Search files or folders"
                value={query}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                onChange={(e) => search(e.target.value)}
              />
              <div>
                {available.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    title={f.name + " · " + locationLabel(f.folder)}
                    onClick={() => choose(f)}
                  >
                    {assetKind(f) === "Video" ? (
                      <Film />
                    ) : (
                      <img
                        loading="lazy"
                        alt=""
                        src={
                          "/api/media/" +
                          encodeURIComponent(f.id) +
                          "?size=thumb"
                        }
                      />
                    )}
                    <span>{f.name}</span>
                  </button>
                ))}
              </div>
              {!available.length && <small>No matching media.</small>}
            </div>
          )}
          {brief && file && (
            <small>
              {uses.length
                ? "Also used in " +
                  uses
                    .slice(0, 4)
                    .map((i) => i.title)
                    .join(", ")
                : "First use in this queue."}
            </small>
          )}
          {brief && (
            <label>
              <span>
                <Sparkles /> Generation prompt{file ? " (optional)" : ""}
              </span>
              <textarea
                placeholder="Describe the scene, lighting and camera angle…"
                rows={4}
                required={!file}
                minLength={3}
                maxLength={2500}
                value={prompt}
                onChange={(e) => describe(e.target.value)}
              />
              {!file && (
                <small>
                  Leave media empty to save an AI brief for later generation.
                </small>
              )}
            </label>
          )}
        </section>
        <section className="cpFields">
          <strong>Post to</strong>
          <div className="cpNetworks">
            {channels
              .filter((c) => !brief || kind === "Video" || c !== "YouTube")
              .map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={selected.includes(c)}
                  onClick={() =>
                    select(
                      selected.includes(c)
                        ? selected.filter((n) => n !== c)
                        : [...selected, c],
                    )
                  }
                >
                  <Network name={c} />
                  {c}
                  {selected.includes(c) && <Check />}
                </button>
              ))}
          </div>
          {!selected.length && (
            <small role="alert">Select at least one channel.</small>
          )}
          <label>
            Title
            <input
              required
              maxLength={180}
              value={title}
              placeholder="Give your post a title"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="cpCopy">
            {post && (
              <div className="cpTabs">
                {(["All", ...selected] as const).map((c) => (
                  <button
                    type="button"
                    key={c}
                    aria-pressed={writing === c}
                    onClick={() => focus(c)}
                  >
                    {c === "All" ? "Shared" : c}
                    {c !== "All" && custom[c] ? " •" : ""}
                  </button>
                ))}
              </div>
            )}
            {writing === "YouTube" && (
              <label>
                YouTube title
                <input
                  value={yt}
                  placeholder={title || "Use post title"}
                  onChange={(e) => videoTitle(e.target.value)}
                />
              </label>
            )}
            <label>
              <span className="cpLine">
                {writing === "YouTube" ? "Description" : "Caption"}
                <small>
                  {text.length.toLocaleString()} / {limit.toLocaleString()}
                </small>
              </span>
              <textarea
                rows={5}
                placeholder={
                  writing === "All"
                    ? "Write a caption and add #hashtags…"
                    : caption || "Leave blank to use the shared caption"
                }
                required={!!brief && !!file}
                value={text}
                maxLength={limit}
                onChange={(e) =>
                  writing === "All"
                    ? setCaption(e.target.value)
                    : customize({ ...custom, [writing]: e.target.value })
                }
              />
            </label>
            {writing !== "All" && (
              <small>Leave blank to use the shared caption.</small>
            )}
          </div>
          <div className="cpPlan">
            <strong>
              <CalendarDays /> Schedule <small>Malaysia · MYT</small>
            </strong>
            <div>
              <label>
                Planned date and time
                <input
                  type="datetime-local"
                  value={date}
                  required={!!brief || !["Draft", "In review"].includes(status)}
                  onChange={(e) => plan(e.target.value)}
                />
              </label>
              {post && (
                <label>
                  Status
                  <select
                    value={status}
                    onChange={(e) => stage(e.target.value as Post["status"])}
                  >
                    {stages.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <small>
              {post
                ? "Plan in Studio. Confirm scheduling separately on each platform."
                : "Confirm the final date and time during approval."}
            </small>
          </div>
          {post ? (
            <details>
              <summary>Campaign, cover and links</summary>
              <div className="pair">
                <label>
                  Campaign
                  <input name="campaign" defaultValue={post.campaign} />
                </label>
                <label>
                  Cover
                  <select name="art" defaultValue={post.art}>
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
                  type="url"
                  name="drive"
                  pattern="https://.*"
                  defaultValue={post.drive}
                />
              </label>
              <label>
                Published link
                <input
                  type="url"
                  name="url"
                  pattern="https://.*"
                  defaultValue={post.url}
                />
              </label>
            </details>
          ) : (
            <label>
              Rights and production notes
              <input
                maxLength={500}
                value={note}
                placeholder="Optional"
                onChange={(e) => annotate(e.target.value)}
              />
            </label>
          )}
        </section>
      </div>
      <div className="cpFooter">
        {cancel && (
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        )}
        <button
          className="primary"
          disabled={busy || uploading || !selected.length || !title.trim()}
        >
          {action}
        </button>
      </div>
    </form>
  );
}
