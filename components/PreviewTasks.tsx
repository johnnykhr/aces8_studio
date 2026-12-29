import { useEffect, useState } from "react";
import { api } from "../lib/client";
import type { Asset } from "../lib/model";
import type { Brief } from "../lib/creative";
import type { Values } from "../lib/catalog";
export type Copy = {
  id: string;
  prompt: string;
  title: string;
  caption: string;
};
export type Snapshot = Partial<Brief> & {
  reference?: string | string[];
  model?: string;
  writer?: string;
  options?: Values;
  settings?: Values;
  job?: Copy;
  result?: Copy;
  outputs?: Asset[];
  added?: Asset[];
};
type Run = {
  id: string;
  status: string;
  model: string;
  started: string;
  context?: Snapshot;
  copy?: Copy;
};
const memory = new Map<string, Snapshot>();
const active = new Map<string, string>();
export function openedRun(person: string) {
  try {
    return (
      sessionStorage.getItem("studio.opened." + person) ?? active.get(person)
    );
  } catch {
    return active.get(person);
  }
}
export function switchRun(person: string, id?: string) {
  if (id) active.set(person, id);
  else active.delete(person);
  try {
    if (id) sessionStorage.setItem("studio.opened." + person, id);
    else sessionStorage.removeItem("studio.opened." + person);
  } catch {}
}
export const keyFor = (person: string, id = openedRun(person) ?? "new") =>
  "studio.composer." + person + "." + id;
export function readDraft(key: string): Snapshot {
  if (!key) return {};
  try {
    return (
      JSON.parse(sessionStorage.getItem(key) ?? "null") ?? memory.get(key) ?? {}
    );
  } catch {
    return memory.get(key) ?? {};
  }
}
export function storeDraft(key: string, value?: Snapshot) {
  if (!key) return;
  if (value) memory.set(key, value);
  else memory.delete(key);
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {}
}
const requests = new Map<string, Promise<any>>();
export function previewStatus(id: string) {
  const active = requests.get(id);
  if (active) return active;
  const task = api("preview-status", { id }).finally(() => requests.delete(id));
  requests.set(id, task);
  return task;
}
export function trackPreview() {
  window.dispatchEvent(new Event("studio:preview"));
}
export function usePreviewTasks(person?: string) {
  const [state, update] = useState<{
    person: string;
    runs: Run[];
    error?: boolean;
  }>();
  useEffect(() => {
    if (!person) return;
    const account = person;
    let disposed = false,
      timer: ReturnType<typeof setTimeout>,
      working = false,
      again = false;
    async function refresh() {
      if (disposed) return;
      if (working) {
        again = true;
        return;
      }
      working = true;
      clearTimeout(timer);
      let delay = 0;
      try {
        const { runs }: { runs: Run[] } = await api("previews", {});
        if (disposed) return;
        update({ person: account, runs });
        const active = runs.filter((r) =>
          ["Submitting", "Pending"].includes(r.status),
        );
        if (active.length) {
          delay = 7000;
          await Promise.allSettled(
            active.slice(0, 3).map((r) => previewStatus(r.id)),
          );
        }
      } catch {
        if (!disposed) {
          update((old) => ({
            person: account,
            runs: old?.person === account ? old.runs : [],
            error: true,
          }));
          delay = 30000;
        }
      } finally {
        working = false;
        if (!disposed && (again || delay)) {
          timer = setTimeout(refresh, again ? 500 : delay);
          again = false;
        }
      }
    }
    const schedule = () => void refresh();
    schedule();
    window.addEventListener("studio:preview", schedule);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("studio:preview", schedule);
    };
  }, [person]);
  return state?.person === person ? state : undefined;
}
export function Stamp({
  value,
  label,
  planned = false,
}: {
  value?: string;
  label: string;
  planned?: boolean;
}) {
  if (!value)
    return (
      <span className="cpStamp" data-label={label}>
        —
      </span>
    );
  const local =
    value.length <= 16
      ? value
      : new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16);
  const day = local.slice(0, 10);
  const clock = local.slice(11, 16);
  const date = new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "2-digit",
  });
  return (
    <time
      className="cpStamp"
      dateTime={clock ? local + "+08:00" : day}
      data-label={label}
      title={
        (planned ? "Planned" : label) +
        " · " +
        day +
        " " +
        (clock ? clock + " MYT" : "· time not recorded")
      }
    >
      {date}
      <span>
        {clock || "—"}
        {planned && clock ? " · Plan" : ""}
      </span>
    </time>
  );
}
export function PreviewTasks({
  person,
  tasks,
  open,
}: {
  person: string;
  tasks: ReturnType<typeof usePreviewTasks>;
  open: () => void;
}) {
  const [all, expand] = useState(false);
  useEffect(() => {
    trackPreview();
  }, []);
  if (!tasks || (!tasks.runs.length && !tasks.error)) return null;
  const active = tasks.runs.filter((r) =>
    ["Submitting", "Pending"].includes(r.status),
  ).length;
  const count = Math.max(active, 1);
  return (
    <section className="box cpTasks">
      <div className="cpLine">
        <h2>My generations{active ? " · " + active + " in progress" : ""}</h2>
        <button onClick={trackPreview}>Refresh</button>
      </div>
      {tasks.error && <p role="alert">Could not refresh preview status.</p>}
      {tasks.runs.slice(0, all ? undefined : count).map((r) => {
        const pending = ["Submitting", "Pending"].includes(r.status),
          ready = r.status === "Complete";
        const title =
          r.context?.title || r.copy?.title || r.context?.prompt || r.model;
        return (
          <div className="item" key={r.id}>
            {ready && (
              <span className="acThumb">
                {/Video|t2v/.test(r.model) ? (
                  <video muted preload="metadata" src={"/api/media/" + r.id} />
                ) : (
                  <img
                    loading="lazy"
                    alt=""
                    src={"/api/media/" + r.id + "?size=thumb"}
                  />
                )}
              </span>
            )}
            <div className="grow">
              <b>{title.slice(0, 80)}</b>
              <small>{r.model}</small>
            </div>
            <Stamp label="Created" value={r.started} />
            <Stamp label="Scheduled" value={r.context?.date} planned />
            <span className="pill">
              {pending ? (
                <span className="generating" role="status">
                  Generating…
                </span>
              ) : ready ? (
                "Ready to preview"
              ) : (
                r.status
              )}
            </span>
            <button
              onClick={() => {
                const main = readDraft(keyFor(person, "new"));
                switchRun(
                  person,
                  main.job?.id === r.id || main.result?.id === r.id
                    ? undefined
                    : "run-" + r.id,
                );
                const key = keyFor(person);
                const previous = readDraft(key);
                if (previous.job?.id !== r.id && previous.result?.id !== r.id) {
                  const copy = r.copy ?? {
                    id: r.id,
                    title: r.context?.title || "",
                    caption: "",
                    prompt: r.context?.prompt || "",
                  };
                  storeDraft(key, {
                    kind: /Video|t2v/.test(r.model) ? "Video" : "Image",
                    ...r.context,
                    ...(r.context?.date
                      ? {}
                      : {
                          date:
                            new Date(Date.now() + 3 * 86400000 + 28800000)
                              .toISOString()
                              .slice(0, 10) + "T18:00",
                        }),
                    job: ready || pending ? copy : undefined,
                  });
                }
                open();
              }}
            >
              {pending
                ? "View progress"
                : ready
                  ? "Open preview"
                  : "Open draft"}
            </button>
          </div>
        );
      })}
      {tasks.runs.length > count && (
        <button onClick={() => expand(!all)}>
          {all
            ? "Show less"
            : "Show recent generations (" + tasks.runs.length + ")"}
        </button>
      )}
    </section>
  );
}
