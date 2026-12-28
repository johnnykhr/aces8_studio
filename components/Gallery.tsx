import { Trail, Destination } from "./Folders";
import {
  childrenOf,
  directory,
  inside,
  leaf,
  locationLabel,
} from "../lib/folders";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileText,
  FolderOpen,
  Folder,
  FolderPlus,
  ArrowUp,
  ImageOff,
  Music2,
  Play,
  Search,
  UploadCloud,
  X,
  Expand,
} from "lucide-react";
import { put } from "@vercel/blob/client";
import type { Data, Asset } from "../lib/model";
import { api } from "../lib/client";
import { mediaKind } from "../lib/creative";

const kind = (f: Asset) =>
  mediaKind(f.ext ? "media." + f.ext : f.name) ||
  ((f.ext || f.name.split(".").pop()) === "mp3" ? "Audio" : "Document");
const size = (f: Asset) =>
  Number(f.bytes) < 1048576
    ? Math.ceil(Number(f.bytes) / 1024) + " KB"
    : (Number(f.bytes) / 1048576).toFixed(1) + " MB";
function Media({ file, large = false }: { file: Asset; large?: boolean }) {
  const [failed, fail] = useState(false),
    [fallback, retry] = useState(false);
  const type = kind(file),
    src = "/api/media/" + encodeURIComponent(file.id);
  const el = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(large);
  useEffect(() => {
    if (large || type !== "Video" || !el.current) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((v) => v.isIntersecting)) {
        show(true);
        obs.disconnect();
      }
    });
    obs.observe(el.current);
    return () => obs.disconnect();
  }, [large, type]);
  return (
    <div ref={el} className="mediaArt">
      {failed ? (
        <>
          <ImageOff /> Preview unavailable
        </>
      ) : type === "Image" ? (
        <img
          alt={file.name}
          loading={large ? "eager" : "lazy"}
          decoding="async"
          src={src + (large || fallback ? "" : "?size=thumb")}
          onError={() => (large || fallback ? fail(true) : retry(true))}
        />
      ) : type === "Video" ? (
        <>
          {visible && (
            <video
              src={src + (large ? "" : "#t=0.1")}
              preload="metadata"
              playsInline
              muted={!large}
              controls={large}
              onError={() => fail(true)}
            />
          )}
          {!large && (
            <span className="mediaPlay">
              <Play />
            </span>
          )}
        </>
      ) : type === "Audio" ? (
        large ? (
          <audio src={src} controls />
        ) : (
          <Music2 />
        )
      ) : (
        <>
          <FileText />
          PDF
        </>
      )}
    </div>
  );
}
type Props = {
  data: Data;
  reload: () => Promise<void>;
  report: (m: string) => void;
};
export function Files({ data, reload, report }: Props) {
  const [folder, choose] = useState(""),
    [search, find] = useState(""),
    [type, filter] = useState("All"),
    [active, open] = useState(""),
    [adding, show] = useState(false),
    [progress, set] = useState(""),
    [message, say] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const folders = directory(data.files, data.folders);
  const edit = data.user.role !== "viewer";
  const createRef = useRef<HTMLDialogElement>(null);
  const [error, warn] = useState("");
  const [saving, hold] = useState(false);
  const term = search.trim().toLowerCase();
  const below = term
    ? folders.filter(
        (p) =>
          p !== folder &&
          inside(p, folder) &&
          leaf(p).toLowerCase().includes(term),
      )
    : childrenOf(folders, folder);
  const files = data.files.filter(
    (f) =>
      (type === "All" || kind(f) === type) &&
      (term
        ? inside(f.folder, folder) &&
          [f.name, locationLabel(f.folder)].some((v) =>
            v.toLowerCase().includes(term),
          )
        : !folder || f.folder === folder),
  );
  function visit(path: string) {
    choose(path);
    find("");
    filter("All");
    say("");
  }
  const index = files.findIndex((f) => f.id === active),
    selected = files[index];
  function step(n: number) {
    open(files[(index + n + files.length) % files.length].id);
  }
  useEffect(() => {
    if (selected) dialog.current?.showModal();
    else dialog.current?.close();
  }, [!!selected]);
  return (
    <div className="library">
      <section className="box mediaPanel">
        <div className="mediaTop">
          <div>
            <h2>
              <FolderOpen />{" "}
              {[
                below.length
                  ? below.length + (below.length === 1 ? " folder" : " folders")
                  : "",
                files.length || !below.length
                  ? files.length + (files.length === 1 ? " file" : " files")
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </h2>
            <p>
              {data.storage
                ? "Private storage · Up to 512 MB per file"
                : "Connect private storage to enable uploads."}
            </p>
          </div>
          {edit && data.storage && (
            <button
              className="primary"
              disabled={!!progress}
              aria-expanded={adding}
              onClick={() => show(!adding)}
            >
              {adding ? <X /> : <UploadCloud />}
              {adding ? "Cancel" : "Upload files"}
            </button>
          )}
        </div>
        {adding && edit && data.storage && (
          <form
            className="mediaUpload"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                values = new FormData(form),
                list = values.getAll("file") as File[],
                path = String(values.get("folder")).trim();
              let completed = 0;
              say("");
              report("");
              try {
                if (!path) throw Error("Choose a destination folder first.");
                if (
                  !list.length ||
                  list.some((f) => !f.size || f.size > 512 * 1024 * 1024)
                )
                  throw Error("Select files between 1 byte and 512 MB.");
                for (const f of list) {
                  const label = completed + 1 + " / " + list.length;
                  set(label + " · 0%");
                  const { id, pathname, clientToken } = await api("upload", {
                    name: f.name,
                    folder: path,
                    ext: f.name.split(".").pop()?.toLowerCase(),
                  });
                  await put(pathname, f, {
                    token: clientToken,
                    access: "private",
                    multipart: f.size > 5 * 1024 * 1024,
                    onUploadProgress: (p) =>
                      set(label + " · " + Math.round(p.percentage) + "%"),
                  });
                  await api("complete", { id });
                  completed++;
                }
                say(completed + " uploaded to " + leaf(path));
                show(false);
                choose(path);
                find("");
                filter("All");
              } catch (err) {
                report(completed + " uploaded. " + String(err));
                form.reset();
              } finally {
                set("");
                if (completed) await reload();
              }
            }}
          >
            <Destination
              key={folder}
              initial={folder || "Marketing/Photos"}
              paths={folders}
              disabled={!!progress}
            />
            <label>
              Choose files
              <input
                type="file"
                multiple
                required
                name="file"
                accept=".mp4,.webm,.mov,.mp3,.jpg,.jpeg,.png,.webp,.pdf"
                disabled={!!progress}
              />
            </label>
            <button className="primary" disabled={!!progress}>
              {progress || "Upload"}
            </button>
          </form>
        )}
        {message && <p role="status">{message}</p>}
        <div className="mediaFilters">
          <div>
            <Search />
            <input
              type="search"
              aria-label="Search files"
              placeholder="Search files or folders"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </div>
          <select
            aria-label="File type"
            value={type}
            onChange={(e) => filter(e.target.value)}
          >
            {["All", "Image", "Video", "Audio", "Document"].map((t) => (
              <option key={t} value={t}>
                {t === "All" ? "All formats" : t}
              </option>
            ))}
          </select>
        </div>
      </section>
      <div className="driveBar">
        {folder && (
          <button
            type="button"
            aria-label="Go up one folder"
            disabled={!!progress}
            onClick={() => visit(folder.split("/").slice(0, -1).join("/"))}
          >
            <ArrowUp />
          </button>
        )}
        <Trail
          path={folder}
          visit={(p) => {
            if (!progress) visit(p);
          }}
        />
        {edit && (
          <button
            className="makeFolder"
            disabled={!!progress}
            onClick={() => {
              warn("");
              createRef.current?.showModal();
            }}
          >
            <FolderPlus />
            New folder
          </button>
        )}
      </div>
      <dialog
        ref={createRef}
        className="sdPanel"
        aria-labelledby="newFolderHeading"
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const name = String(new FormData(form).get("name")).trim();
            const path = folder ? folder + "/" + name : name;
            if (!name || !/^[\p{L}\p{N} _-]+$/u.test(name))
              return warn(
                "Use letters, numbers, spaces, underscores or hyphens.",
              );
            if (path.length > 150)
              return warn(
                "Use a shorter name. The whole folder location must fit in 150 characters.",
              );
            if (folders.includes(path))
              return warn("This folder already exists.");
            hold(true);
            try {
              await api("folder", { parent: folder, name });
              await reload();
              createRef.current?.close();
              form.reset();
              visit(path);
            } catch (err) {
              warn((err as Error).message);
            } finally {
              hold(false);
            }
          }}
        >
          <h2 id="newFolderHeading">New folder</h2>
          <p>In {locationLabel(folder) || "My files"}</p>
          <label>
            Folder name
            <input
              name="name"
              placeholder="e.g. Campaign assets"
              required
              autoFocus
              maxLength={150}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="sdActions">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                createRef.current?.close();
                createRef.current?.querySelector("form")?.reset();
              }}
            >
              Cancel
            </button>
            <button className="primary" disabled={saving}>
              Create folder
            </button>
          </div>
        </form>
      </dialog>
      <div
        className="mediaGrid"
        tabIndex={0}
        role="region"
        aria-label="Media thumbnails"
        key={JSON.stringify([folder, search, type])}
      >
        {below.length > 0 && (
          <>
            <h3 className="driveLabel">
              {term ? "Matching folders" : "Folders"}
            </h3>
            <div className="driveFolders">
              {below.map((path) => {
                const n = data.files.filter((f) =>
                  inside(f.folder, path),
                ).length;
                return (
                  <button
                    key={path}
                    disabled={!!progress}
                    title={locationLabel(path)}
                    onClick={() => visit(path)}
                  >
                    <Folder fill="currentColor" />
                    <span>
                      <strong>{leaf(path)}</strong>
                      <small>
                        {term
                          ? locationLabel(path)
                          : n + " " + (n === 1 ? "file" : "files")}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {!!files.length && below.length > 0 && (
          <h3 className="driveLabel">
            {term ? "Matching files" : folder ? "Files" : "All files"}
          </h3>
        )}
        {!files.length && (!below.length || type !== "All") && (
          <section className="box">
            {term || type !== "All"
              ? "No matching files. Try a different search or format."
              : "This folder is empty."}
          </section>
        )}
        <div className="mediaTiles">
          {files.map((f) => (
            <article className="mediaCard" key={f.id}>
              <button
                className="mediaOpen"
                aria-label={"Preview " + f.name}
                onClick={() => open(f.id)}
              >
                <Media file={f} />
                <span className="mediaOverlay">
                  <span className="mediaFormat">{f.ext || kind(f)}</span>
                  <span className="mediaCaption">
                    <b title={f.name}>{f.name}</b>
                    <span>
                      <Expand /> Preview
                    </span>
                  </span>
                </span>
              </button>
              <a
                className="mediaDownload"
                title={"Download " + f.name}
                href={"/api/download/" + f.id}
                aria-label={"Download " + f.name}
              >
                <Download />
              </a>
            </article>
          ))}
        </div>
      </div>
      <dialog
        ref={dialog}
        className="mediaDialog"
        aria-label="File preview"
        onClose={() => open("")}
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).closest("form")) return;
          if (
            e.target instanceof HTMLInputElement ||
            e.target instanceof HTMLVideoElement ||
            e.target instanceof HTMLAudioElement
          )
            return;
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        {selected && (
          <>
            <div className="mediaTop">
              <div>
                <b>{selected.name}</b>
                <small>{locationLabel(selected.folder)}</small>
              </div>
              <button aria-label="Close preview" onClick={() => open("")}>
                <X />
              </button>
            </div>
            {edit && (
              <details key={selected.id}>
                <summary>Move or rename</summary>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    try {
                      const target = String(new FormData(form).get("folder"));
                      if (!target) return report("Choose a folder first.");
                      await api("move", {
                        ...Object.fromEntries(new FormData(form)),
                        id: selected.id,
                      });
                      form.closest("details")?.removeAttribute("open");
                      choose(target);
                      find("");
                      say("");
                      open("");
                      await reload();
                    } catch (err) {
                      open("");
                      report(String(err));
                    }
                  }}
                >
                  <label>
                    File name
                    <input required name="name" defaultValue={selected.name} />
                  </label>
                  <Destination
                    key={selected.id}
                    initial={selected.folder}
                    paths={folders}
                  />
                  <button className="primary">Save</button>
                </form>
              </details>
            )}
            <Media key={active} file={selected} large />
            <div className="mediaTop">
              <div>
                <button
                  disabled={files.length === 1}
                  aria-label="Previous file"
                  onClick={() => step(-1)}
                >
                  <ArrowLeft />
                </button>
                {index + 1} / {files.length}
                <button
                  disabled={files.length === 1}
                  aria-label="Next file"
                  onClick={() => step(1)}
                >
                  <ArrowRight />
                </button>
              </div>
              <a href={"/api/download/" + active}>
                <Download /> {size(selected)}
              </a>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
