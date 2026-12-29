import {
  previewStatus,
  readDraft,
  storeDraft,
  keyFor,
  trackPreview,
} from "./PreviewTasks";
import { referenceField } from "../lib/catalog";
import { useDialog } from "./StudioDialogs";
import { ModelSettings, useModels } from "./ModelSettings";
import { usd } from "../lib/creative";
import { useRef, useState, useEffect } from "react";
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
type Props = {
  videoTester?: boolean;
  data: Data;
  cancel?: () => void;
  busy?: boolean;
} & (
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
  const storageKey = brief ? keyFor(data.user.id, (brief as Candidate).id) : "";
  const [restore] = useState(() => readDraft(storageKey));
  const start = post ?? { ...brief!, ...restore };
  const [reference, setReference] = useState<string[]>(() =>
    Array.isArray(restore.reference)
      ? restore.reference
      : restore.reference
        ? [restore.reference]
        : (start.references ?? []),
  );
  const [refOpen, showRefs] = useState(false),
    [refQuery, searchRefs] = useState(""),
    [refDrag, dragRefs] = useState(false);

  const referencePicker = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(start.title),
    [caption, setCaption] = useState(start.caption),
    [selected, select] = useState<Channel[]>(
      post && !post.id ? ["Instagram", "Facebook"] : start.channels,
    ),
    [file, attach] = useState(start.file),
    [kind, format] = useState<Brief["kind"]>(
      restore.kind ||
        brief?.kind ||
        assetKind(data.files.find((f) => f.id === start.file)) ||
        "Image",
    ),
    [status, stage] = useState(post?.status ?? "Draft"),
    [date, plan] = useState(start.date),
    [prompt, describe] = useState(start.prompt ?? ""),
    [library, browse] = useState(false),
    [query, search] = useState(""),
    [added, add] = useState<Asset[]>(restore.added ?? []),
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
  const showDialog = useDialog();
  const admin = data.user.role === "admin";
  const config = useModels(kind, admin, restore);
  const { writer, model } = config;
  const refField = referenceField(config.schema);
  const refImages = files.filter(
    (f) =>
      assetKind(f) === "Image" &&
      f.bytes <= 20 * 1024 * 1024 &&
      (f.folder + " " + f.name).toLowerCase().includes(refQuery.toLowerCase()),
  );
  const refLimit = refField?.plural ? (refField.max ?? 12) : refField ? 1 : 0;
  const extra =
    refField?.plural && Array.isArray(config.settings[refField.key])
      ? config.settings[refField.key].length
      : 0;
  const incompatible =
    reference.length > 0 && reference.length + extra > refLimit;
  function toggleRef(id: string) {
    setReference((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 12
          ? [...prev, id]
          : prev,
    );
  }
  const compatible =
    config.list?.models.filter(
      (m) =>
        m.kind === kind &&
        m.reference &&
        (m.referenceLimit ?? 1) >= reference.length,
    ) ?? [];
  const suggested =
    compatible.find((m) => m.id === "google/nano-banana/edit") ??
    compatible.find(
      (m) =>
        m.type === (kind === "Image" ? "image-to-image" : "image-to-video"),
    ) ??
    compatible[0];
  const allowed =
    admin ||
    ((config.list?.videoTester || props.videoTester) && kind === "Video");
  const needsPrompt =
    writer.id !== "none" ||
    Object.hasOwn(config.schema?.properties ?? {}, "prompt");
  const [quoting, quote] = useState(false);
  const [outputs, setOutputs] = useState<Asset[]>(restore.outputs ?? []);
  const [pending, waitFor] = useState(false),
    [message, say] = useState("");
  const [job, remember] = useState<
    | {
        id: string;
        prompt: string;
        title: string;
        caption: string;
      }
    | undefined
  >(restore.job);
  const [result, showResult] = useState<
    | {
        id: string;
        prompt: string;
        title: string;
        caption: string;
      }
    | undefined
  >(restore.result);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    if (restore.job) void poll(restore.job);
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!storageKey) return;
    storeDraft(storageKey, {
      kind,
      title,
      caption,
      channels: selected,
      date,
      file,
      prompt,
      reference,
      outputs,
      added,
      job,
      result,
      model: model?.id ?? restore.model,
      writer: config.list ? writer.id : restore.writer,
      settings: config.schema ? config.settings : restore.settings,
      options: config.options,
    });
  }, [
    storageKey,
    kind,
    title,
    caption,
    selected,
    date,
    file,
    prompt,
    reference,
    outputs,
    added,
    job,
    result,
    model?.id,
    writer.id,
    config.schema,
    config.settings,
    config.options,
  ]);
  const uploading = progress !== null || pending || quoting;
  async function poll(draft: NonNullable<typeof job>) {
    if (running.current) return;
    running.current = true;
    waitFor(true);
    say("Generating preview…");
    try {
      for (let step = 0; step < 60; step++) {
        if (step) await new Promise((done) => setTimeout(done, 5000));
        if (!mounted.current) return;
        const {
          asset,
          copy,
          status,
          extras = [],
        } = await previewStatus(draft.id);
        if (copy) draft = copy;
        if (asset) {
          trackPreview();
          setOutputs([asset, ...extras]);
          add((old) => [
            asset,
            ...extras,
            ...old.filter(
              (f) =>
                f.id !== asset.id && !extras.some((v: Asset) => v.id === f.id),
            ),
          ]);
          attach(asset.id);
          browse(false);
          showResult(draft);
          setTitle((old) => (old.trim() ? old : draft.title));
          setCaption((old) => (old.trim() ? old : draft.caption));
          remember(undefined);
          say("Preview ready. Check the media and copy before saving.");
          return;
        }
        if (!["Pending", "Submitting"].includes(status)) {
          remember(undefined);
          say(
            "Generation failed. Check WaveSpeed history before trying again.",
          );
          return;
        }
      }
      say("Still processing. Check again without starting a new generation.");
    } catch (e) {
      if ((e as Error).message === "Preview not found.") {
        remember(undefined);
        say("Preview was not submitted. Your draft is still here.");
        return;
      }
      say("Could not load the preview. Check again without a new charge.");
    } finally {
      running.current = false;
      waitFor(false);
    }
  }
  async function generatePreview() {
    if (!model || !config.enabled || quoting) return;
    const payload = {
      id: crypto.randomUUID(),
      model: model.id,
      writer: writer.id,
      prompt: prompt.trim() || model.label,
      kind,
      reference,
      context: {
        title,
        caption,
        date,
        channels: selected.length ? selected : undefined,
      },
      settings: config.settings,
      options: config.options,
    };
    quote(true);
    say("");
    let estimate;
    try {
      estimate = await api("estimate", payload);
    } catch (e) {
      say((e as Error).message);
      return;
    } finally {
      quote(false);
    }
    showDialog({
      kind: "billing",
      title: "Generate a preview?",
      message:
        "WaveSpeed will receive your prompt, settings and any reference URLs. This uses account credits and saves the result in Media Library. Approval is a separate step.",
      details: [
        ["LLM", writer.label],
        ["Media", model.id],
        ["LLM allowance", "US" + usd(estimate.allowance)],
        ["Estimated cost", "US" + usd(estimate.cost)],
      ],
      action: "Generate",
      accept: async () => {
        if (running.current) return;
        running.current = true;
        remember({ id: payload.id, title, caption, prompt });
        waitFor(true);
        report("");
        browse(false);
        say(
          writer.id !== "none"
            ? "Writing copy and preparing media…"
            : "Submitting prompt…",
        );
        try {
          window.setTimeout(trackPreview, 2200);
          const draft = await api("preview", {
            ...payload,
            cost: estimate.cost,
          });
          trackPreview();
          remember(draft);
          running.current = false;
          await poll(draft);
        } catch (e) {
          trackPreview();
          remember(undefined);
          running.current = false;
          waitFor(false);
          say(
            (e as Error).message + " Check Generation Costs before retrying.",
          );
        }
      },
    });
  }
  const available = files.filter(
    (f) =>
      assetKind(f) &&
      assetKind(f) === kind &&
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
  async function upload(list: FileList, asReference = false) {
    if (!list.length || uploading || job) return;
    const batch = Array.from(list);
    if (
      asReference &&
      (batch.length + reference.length > 12 ||
        batch.some(
          (f) =>
            mediaKind(f.name) !== "Image" ||
            !f.size ||
            f.size > 20 * 1024 * 1024,
        ))
    )
      return report(
        "Choose up to 12 JPG, PNG or WebP references, each up to 20 MB.",
      );
    const f = list[0],
      type = mediaKind(f.name);
    if (!data.storage) return report("Private storage is unavailable.");
    if (
      (!asReference && list.length !== 1) ||
      !type ||
      !f.size ||
      f.size > 512 * 1024 * 1024
    )
      return report(
        "Choose one JPG, PNG, WebP, MP4, MOV or WebM file up to 512 MB.",
      );
    if (!asReference && type !== kind)
      return report("Switch to " + type + " before uploading this file.");
    track(0);
    report("");
    browse(false);
    try {
      for (const [index, f] of batch.entries()) {
        const folder = asReference ? "References" : "Studio uploads",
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
          onUploadProgress: (p) =>
            track(Math.round((100 * index + p.percentage) / batch.length)),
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
        if (asReference) {
          setReference((prev) => [...prev, id]);
          continue;
        }
        attach(id);
        setTitle((old) =>
          old.trim() ? old : name.replace(/\.[^.]+$/, "").slice(0, 180),
        );
      }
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
        if (uploading || job || !selected.length || !title.trim()) return;
        const common = {
          references: reference,
          title: title.trim(),
          channels: selected,
          caption,
          file,
          date,
        };
        if (props.post)
          props.save({
            ...props.post,
            prompt,
            ...common,
            ...custom,
            yt,
            status,
            id: props.post.id || Date.now(),
          });
        else props.save({ ...props.brief, ...common, kind, prompt });
      }}
    >
      <div className="cpGrid">
        <section className="cpMedia">
          <div className="cpLine">
            <strong>Media</strong>
            {
              <div className="cpSwitch">
                {(["Image", "Video"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={uploading || !!job}
                    aria-pressed={kind === k}
                    onClick={() => {
                      if (k === kind) return;
                      format(k);
                      config.pickMedia("");
                      setOutputs([]);
                      say("");
                      showResult(undefined);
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
            }
          </div>
          <input
            ref={picker}
            hidden
            type="file"
            accept={
              kind === "Video" ? ".mp4,.webm,.mov" : ".jpg,.jpeg,.webp,.png"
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
            {pending ? (
              <div role="status">
                <span className="generating">Generating…</span>
              </div>
            ) : progress !== null ? (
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
                  {kind === "Video" ? "Add a video" : "Add a photo"}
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
                  {kind === "Image" ? "JPG, PNG, WebP" : "MP4, MOV, WebM"} · 512
                  MB max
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
              disabled={uploading || !!job}
              aria-expanded={library}
              onClick={() => browse(!library)}
            >
              <Images /> Media library <ChevronDown />
            </button>
            {file && data.storage && (
              <button
                type="button"
                disabled={uploading || !!job}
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
          {outputs.length > 1 && (
            <div className="cpTools">
              {outputs.map((o, i) => (
                <button
                  key={o.id}
                  type="button"
                  disabled={uploading || !!job}
                  aria-pressed={o.id === file}
                  onClick={() => attach(o.id)}
                >
                  Output {i + 1}
                  {o.id === file && <Check />}
                </button>
              ))}
            </div>
          )}
          <strong>Post to</strong>
          <div className="cpNetworks">
            {channels
              .filter((c) => kind === "Video" || c !== "YouTube")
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
        </section>
        <section className="cpGeneration">
          {
            <>
              <label>
                <span>
                  <Sparkles /> Generation prompt{file ? " (optional)" : ""}
                </span>
                <textarea
                  placeholder="Describe the scene, lighting and camera angle…"
                  rows={4}
                  required={!!brief && !file}
                  minLength={brief && !file ? 3 : undefined}
                  maxLength={2500}
                  value={prompt}
                  disabled={pending || !!job}
                  onChange={(e) => describe(e.target.value)}
                />
              </label>
              <div
                className="cpReference"
                data-hover={refDrag}
                onDragOver={(e) => {
                  e.preventDefault();
                  dragRefs(true);
                }}
                onDragLeave={() => dragRefs(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  dragRefs(false);
                  void upload(e.dataTransfer.files, true);
                }}
              >
                <strong>Reference images · {reference.length}/12</strong>
                <div className="cpTools">
                  <button
                    type="button"
                    disabled={uploading || !!job}
                    aria-expanded={refOpen}
                    onClick={() => showRefs(!refOpen)}
                  >
                    Media library
                  </button>
                  <button
                    type="button"
                    disabled={uploading || !!job || !data.storage}
                    onClick={() => referencePicker.current?.click()}
                  >
                    Upload images
                  </button>
                </div>
                <input
                  hidden
                  multiple
                  ref={referencePicker}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    if (e.target.files) void upload(e.target.files, true);
                    e.target.value = "";
                  }}
                />
                <small>Drop images here · JPG, PNG or WebP · 20 MB each</small>
                {refOpen && (
                  <div className="cpPicker">
                    <input
                      type="search"
                      aria-label="Search reference images"
                      placeholder="Search images or folders"
                      value={refQuery}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.preventDefault();
                      }}
                      onChange={(e) => searchRefs(e.target.value)}
                    />
                    <div>
                      {refImages.map((f) => (
                        <button
                          type="button"
                          key={f.id}
                          title={locationLabel(f.folder) + " · " + f.name}
                          aria-pressed={reference.includes(f.id)}
                          disabled={
                            uploading ||
                            !!job ||
                            (reference.length >= 12 &&
                              !reference.includes(f.id))
                          }
                          onClick={() => toggleRef(f.id)}
                        >
                          <img
                            alt=""
                            loading="lazy"
                            src={
                              "/api/media/" +
                              encodeURIComponent(f.id) +
                              "?size=thumb"
                            }
                          />
                          <span>
                            {reference.includes(f.id) ? "✓ " : ""}
                            {f.name}
                          </span>
                        </button>
                      ))}
                    </div>
                    {!refImages.length && <small>No matching images.</small>}
                  </div>
                )}
                {reference.length > 0 && (
                  <>
                    <div className="refStrip">
                      {reference.map((id, i) => (
                        <button
                          type="button"
                          key={id}
                          disabled={uploading || !!job}
                          title={files.find((f) => f.id === id)?.name}
                          aria-label={"Remove reference " + (i + 1)}
                          onClick={() => toggleRef(id)}
                        >
                          <img
                            alt=""
                            src={
                              "/api/media/" +
                              encodeURIComponent(id) +
                              "?size=thumb"
                            }
                          />
                          <span>{i + 1} ×</span>
                        </button>
                      ))}
                    </div>
                    {config.schema &&
                      (incompatible ? (
                        <div role="alert">
                          {refLimit
                            ? "This model accepts " +
                              refLimit +
                              " image(s) including URLs."
                            : "This model does not accept references."}{" "}
                          {suggested && (
                            <button
                              type="button"
                              disabled={uploading || !!job}
                              onClick={() => config.pickMedia(suggested.id)}
                            >
                              Use {suggested.id}
                            </button>
                          )}
                        </div>
                      ) : (
                        <small>
                          Sent to WaveSpeed for pricing and generation in the
                          order shown.{" "}
                          {refField?.plural
                            ? "Additional URLs follow these images."
                            : "Replaces the image URL in model settings."}
                        </small>
                      ))}
                  </>
                )}
              </div>
              <div className="cpGenerate">
                <ModelSettings
                  key={kind}
                  kind={kind}
                  state={config}
                  admin={admin}
                  locked={uploading || !!job}
                />
                <small>
                  {!allowed
                    ? "An Owner or Admin can generate previews."
                    : config.schema &&
                        !Object.hasOwn(config.schema.properties, "prompt")
                      ? "This model uses the reference inputs below Model settings. The prompt is for copy only."
                      : writer.id !== "none"
                        ? "The LLM refines your prompt and suggests a title and caption. Existing text stays in place."
                        : "Generate media from your exact prompt. Add your own title and caption."}
                </small>
                <div className="cpLine">
                  <small>Check price with WaveSpeed before generating</small>
                  <button
                    type="button"
                    className="primary"
                    disabled={
                      !allowed ||
                      (!job && (!config.enabled || incompatible)) ||
                      uploading ||
                      !data.storage ||
                      ((needsPrompt || !!prompt.trim()) &&
                        prompt.trim().length < 3)
                    }
                    onClick={() => (job ? void poll(job) : generatePreview())}
                  >
                    <Sparkles />
                    {quoting ? (
                      "Checking cost…"
                    ) : pending ? (
                      <span className="generating">Generating…</span>
                    ) : job ? (
                      "Check preview"
                    ) : result ? (
                      "Generate again"
                    ) : (
                      "Generate"
                    )}
                  </button>
                </div>
                {message && <small role="status">{message}</small>}
                {result && outputs.some((o) => o.id === file) && (
                  <details open>
                    <summary>Preview details</summary>
                    <p>{result.prompt}</p>
                    {result.caption && (
                      <>
                        <b>{result.title}</b>
                        <p>{result.caption}</p>
                        {(result.caption !== caption ||
                          result.title !== title) && (
                          <button
                            type="button"
                            onClick={() => {
                              setTitle(result.title);
                              setCaption(result.caption);
                            }}
                          >
                            Use suggested title and caption
                          </button>
                        )}
                      </>
                    )}
                  </details>
                )}
              </div>
            </>
          }
        </section>
      </div>
      <div className="cpFooter">
        {cancel && (
          <button type="button" onClick={cancel}>
            {brief && !(brief as Candidate).id ? "Back to my draft" : "Cancel"}
          </button>
        )}
        <button
          className="primary"
          disabled={
            busy || uploading || !!job || !selected.length || !title.trim()
          }
        >
          {action}
        </button>
      </div>
    </form>
  );
}
