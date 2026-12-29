import { api } from "../lib/client";
import { useDialog } from "./StudioDialogs";
import { useState } from "react";
import { Data, Post, stages } from "../lib/model";
import { art, fmt } from "./Post";
import { CalendarDays, Clock, FilePen, CheckCheck } from "lucide-react";
export const today = (n = 0) =>
  new Date(Date.now() + 28800000 + n * 86400000).toISOString().slice(0, 10);
function Chart({ posts }: { posts: Post[] }) {
  const [views, set] = useState(false);
  const dates = Array.from({ length: 7 }, (_, i) => today(views ? i - 6 : i));
  const vals = dates.map((d) =>
    posts
      .filter((p) => p.date.startsWith(d))
      .reduce(
        (sum, p) =>
          sum +
          (views
            ? p.status === "Published"
              ? Number(p.history.at(-1)?.views || 0)
              : 0
            : 1),
        0,
      ),
  );
  const step = Math.max(1, Math.ceil(Math.max(...vals) / 4));
  return (
    <div className="box chart">
      <div className="row between">
        <div>
          <h2>{views ? "Recorded views" : "Content calendar"}</h2>
          <p>
            {vals.reduce((a, b) => a + b, 0).toLocaleString()}{" "}
            {views
              ? "views by publication date · Last 7 days"
              : "posts planned · Next 7 days"}
          </p>
        </div>
        <select
          aria-label="Chart"
          value={Number(views)}
          onChange={(e) => set(e.target.value === "1")}
        >
          <option value="0">Planned posts</option>
          <option value="1">Views</option>
        </select>
      </div>
      <div className="plot">
        {[0, 1, 2, 3, 4].map((n) => (
          <div className="tick" key={n} style={{ bottom: n * 25 + "%" }}>
            <small>
              {Intl.NumberFormat("en", { notation: "compact" }).format(
                step * n,
              )}
            </small>
          </div>
        ))}
        {dates.map((d, i) => (
          <div key={d} className="column" tabIndex={0}>
            <div
              className="bar"
              style={{
                height: (vals[i] / step) * 25 + "%",
                animationDelay: i * 45 + "ms",
              }}
            />
            <span style={{ bottom: (vals[i] / step) * 25 + "%" }}>
              {vals[i]}
            </span>
            <small>
              {new Date(d + "T12:00").toLocaleDateString("en", {
                weekday: "short",
              })}
            </small>
          </div>
        ))}
      </div>
    </div>
  );
}
function Activity({
  data,
  reload,
}: {
  data: Data;
  reload: () => Promise<void>;
}) {
  const confirm = useDialog();
  const [term, setTerm] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const ids = data.user.id === "owner" ? data.activityIds : undefined;
  const rows = data.log
    .map((label, i) => ({ label, id: ids?.[i] }))
    .filter((row) =>
      row.label.toLowerCase().includes(term.trim().toLowerCase()),
    );
  const chosen = rows.filter((row) => row.id && selected.includes(row.id));
  async function remove() {
    setBusy(true);
    try {
      const { removed } = await api("activity/delete", {
        ids: chosen.map((row) => row.id),
      });
      setSelected([]);
      await reload();
      setStatus(
        removed === 1 ? "1 entry deleted." : removed + " entries deleted.",
      );
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="box">
      <div className="row" style={{ flexWrap: "wrap" }}>
        <input
          type="search"
          className="grow"
          style={{ minWidth: 0, flexBasis: 180 }}
          placeholder="Search activity"
          aria-label="Search activity"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setSelected([]);
            setStatus("");
          }}
        />
        {ids && (
          <button
            disabled={busy || !chosen.length}
            onClick={() =>
              confirm({
                kind: "remove",
                title: "Delete selected activity?",
                message:
                  "These entries will disappear for everyone. Team access and posts will stay unchanged.",
                details: chosen.map(
                  ({ label }, i) => [String(i + 1), label] as [string, string],
                ),
                action: "Delete selected",
                accept: remove,
              })
            }
          >
            Delete selected ({chosen.length})
          </button>
        )}
      </div>
      <small role="status">{status}</small>
      {rows.map(({ label, id }, i) => (
        <div className="item" key={id ?? i}>
          {id && (
            <input
              type="checkbox"
              disabled={busy}
              aria-label={"Select " + label}
              checked={selected.includes(id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, id]
                    : selected.filter((v) => v !== id),
                )
              }
            />
          )}
          <span style={{ overflowWrap: "anywhere" }}>{label}</span>
        </div>
      ))}
      {!rows.length && (term ? "No matching activity." : "No activity yet.")}
    </div>
  );
}
export function Board({
  reload,
  data,
  page,
  go,
  open,
  create,
  save,
  filter,
  setFilter,
}: {
  reload: () => Promise<void>;
  data: Data;
  page: string;
  go: (name: string) => void;
  open: (p: Post) => void;
  create: (d?: string) => void;
  save: (d: Data, m: string) => void;
  filter: string;
  setFilter: (s: string) => void;
}) {
  const showDialog = useDialog();
  const [month, setMonth] = useState(today().slice(0, 7)),
    [y, m] = month.split("-").map(Number);
  const [search, setSearch] = useState("");
  const posts = [...data.posts].sort((a, b) =>
    (a.date || "z").localeCompare(b.date || "z"),
  );
  const edit = data.user.role !== "viewer";
  const cards = (list: Post[]) =>
    list.length ? (
      <div className="grid">
        {list.map((p) => (
          <button key={p.id} className="card" onClick={() => open(p)}>
            <div className="cover">
              <img alt="" src={art(p)} />
              <div className="overlay">
                <div>
                  <span className="pill">{p.status}</span>
                </div>
                <div>{p.channels.join(" · ")}</div>
              </div>
            </div>
            <div className="caption">
              <div className="title">{p.title}</div>
              <small>
                <CalendarDays />
                {fmt(p.date)}
              </small>
            </div>
          </button>
        ))}
      </div>
    ) : (
      <div className="box">No posts here yet.</div>
    );
  const tasks = (
    <div className="box">
      <h2>Production tasks</h2>
      {edit && (
        <form
          className="item"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            save(
              {
                ...data,
                tasks: [
                  ...data.tasks,
                  {
                    title: String(f.get("title")),
                    owner: String(f.get("owner")),
                  },
                ],
              },
              "Added a task",
            );
            form.reset();
          }}
        >
          <input
            className="grow"
            name="title"
            placeholder="Task title"
            required
            maxLength={180}
          />
          <select className="grow" name="owner" aria-label="Assignee">
            <option value="">Unassigned</option>
            {data.team
              .filter((t) => t.active)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
          <button className="primary">Add task</button>
        </form>
      )}
      {data.tasks.map((t, i) => (
        <div className="item" key={i}>
          <input
            type="checkbox"
            aria-label="Complete task"
            disabled={!edit}
            checked={!!t.done}
            onChange={() =>
              save(
                {
                  ...data,
                  tasks: data.tasks.map((v, j) =>
                    i === j ? { ...v, done: !v.done } : v,
                  ),
                },
                "Updated a task",
              )
            }
          />
          <span
            className="grow"
            style={{ textDecoration: t.done ? "line-through" : "" }}
          >
            {t.title}
          </span>
          <small>
            {data.team.find((u) => u.id === t.owner)?.name || "Unassigned"}
          </small>
          {edit && (
            <button
              aria-label="Remove task"
              onClick={() =>
                showDialog({
                  kind: "remove",
                  title: "Remove task?",
                  message: `“${t.title}” will be removed for everyone in this workspace.`,
                  action: "Remove task",
                  accept: () =>
                    save(
                      { ...data, tasks: data.tasks.filter((_, j) => j !== i) },
                      "Removed a task",
                    ),
                })
              }
            >
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
  if (page === "Tasks") return tasks;
  if (page === "Activity") return <Activity data={data} reload={reload} />;
  if (page === "Analytics") {
    const live = posts.filter((p) => p.status === "Published");
    return (
      <>
        <div className="box">
          <h2>
            {live
              .reduce((sum, p) => sum + Number(p.history.at(-1)?.views || 0), 0)
              .toLocaleString()}{" "}
            views
          </h2>
          <p>
            Open a published post to record performance. Totals use its latest
            snapshot.
          </p>
        </div>
        {cards(live)}
      </>
    );
  }
  if (page === "Campaigns")
    return posts.length ? (
      <>
        {[...new Set(posts.map((p) => p.campaign))].map((c) => (
          <section key={c}>
            <h2 className="section">{c || "Unassigned"}</h2>
            {cards(posts.filter((p) => p.campaign === c))}
          </section>
        ))}
      </>
    ) : (
      <p>Add a campaign name to a post to start a collection.</p>
    );
  if (page === "Content")
    return (
      <>
        <div className="row section">
          <input
            placeholder="Search posts and campaigns"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            style={{ maxWidth: 150 }}
            value={filter}
            aria-label="Filter by status"
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {cards(
          posts.filter(
            (p) =>
              (!filter || filter === p.status) &&
              [p.title, p.campaign, p.caption]
                .join(" ")
                .toLowerCase()
                .includes(search.toLowerCase()),
          ),
        )}
      </>
    );
  if (page === "Calendar") {
    const shift = (n: number) =>
      setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
    return (
      <>
        <div className="box">
          <div className="row between">
            <button onClick={() => shift(-1)}>❮</button>
            <h2>
              {new Date(y, m - 1).toLocaleString("en", {
                month: "long",
                year: "numeric",
              })}
            </h2>
            <button onClick={() => shift(1)}>❯</button>
          </div>
          <div className="cal">
            {"Sun Mon Tue Wed Thu Fri Sat".split(" ").map((d) => (
              <small key={d}>{d}</small>
            ))}
            {Array.from({ length: new Date(y, m - 1).getDay() }, (_, i) => (
              <div key={"empty" + i} />
            ))}
            {Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
              const date = month + "-" + String(i + 1).padStart(2, "0");
              return (
                <div key={date} className="day">
                  <button
                    disabled={!edit}
                    style={{
                      background: date === today() ? "#b8defb" : "white",
                    }}
                    onClick={() => create(date)}
                  >
                    {i + 1}
                  </button>
                  {posts
                    .filter((p) => p.date.startsWith(date))
                    .map((p) => (
                      <button key={p.id} onClick={() => open(p)}>
                        {p.title}
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
        </div>
        {posts.some((p) => !p.date) && (
          <>
            <h2 className="section">Undated</h2>
            {cards(posts.filter((p) => !p.date))}
          </>
        )}
      </>
    );
  }
  return (
    <>
      <Chart posts={posts} />
      <div className="grid">
        {["Scheduled", "In review", "Draft", "Published"].map((s, i) => {
          const Icon = [CalendarDays, Clock, FilePen, CheckCheck][i];
          return (
            <button
              className="stat"
              key={s}
              onClick={() => {
                go("Content");
                setFilter(s);
              }}
            >
              <span className="badge">
                <Icon />
              </span>
              <strong>{posts.filter((p) => p.status === s).length}</strong>
              <b>{s}</b>
              <small>
                {
                  [
                    "Confirmed posts",
                    "Awaiting approval",
                    "In production",
                    "Live posts",
                  ][i]
                }
              </small>
            </button>
          );
        })}
      </div>
      <div className="row between section">
        <h2>Upcoming posts</h2>
        <button className="link" onClick={() => go("Calendar")}>
          View calendar →
        </button>
      </div>
      {cards(posts.filter((p) => p.status !== "Published").slice(0, 4))}
      {tasks}
    </>
  );
}
