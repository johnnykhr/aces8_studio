"use client";
import { Balance } from "../components/Balance";
import { Notifications } from "../components/Notifications";
import { useDialog } from "../components/StudioDialogs";
import { useEffect, useState, useRef } from "react";
import { motion, MotionConfig } from "motion/react";
import {
  Sparkles,
  PanelsTopLeft,
  Palette,
  Inbox,
  Archive,
  SlidersHorizontal,
  Brush,
  ChartNoAxesCombined,
  Wallet,
  Plug,
  Share2,
  LayoutDashboard,
  CalendarDays,
  Clapperboard,
  FolderOpen,
  Megaphone,
  ListChecks,
  ChartColumn,
  History,
  Users,
  UserRound,
  Settings,
  PanelLeft,
  LogOut,
  Plus,
  Menu,
  RefreshCw,
} from "lucide-react";
import { channels, Data, Post, records } from "../lib/model";
import { api } from "../lib/client";
import { Files, Login, Team } from "../components/Access";
import { Board, today } from "../components/Board";
import { Editor } from "../components/Post";
import { sections } from "../lib/creative";
import {
  Automation,
  Monthly,
  Skeleton,
  useQueue,
} from "../components/Automation";
const headings: Record<number, string> = {
  0: "WORKSPACE",
  4: "AI AUTOMATION",
  10: "PRODUCTION",
  13: "INSIGHTS",
  17: "MANAGEMENT",
};
const pages = [
  "Overview",
  "Calendar",
  "Content",
  "Media library",
  ...sections.slice(0, 6),
  "Campaigns",
  "Tasks",
  "Brand Kit",
  "Analytics",
  "AI Performance",
  "Generation Costs",
  "Activity",
  "Team",
  "Social Accounts",
  "Integrations",
  "My profile",
  "Settings",
];
const icons = [
  LayoutDashboard,
  CalendarDays,
  Clapperboard,
  FolderOpen,
  Sparkles,
  PanelsTopLeft,
  Palette,
  Inbox,
  Archive,
  SlidersHorizontal,
  Megaphone,
  ListChecks,
  Brush,
  ChartColumn,
  ChartNoAxesCombined,
  Wallet,
  History,
  Users,
  Share2,
  Plug,
  UserRound,
  Settings,
];
const steps = [
  [
    "Command Centre",
    "Plan three images and two videos each day. Set your style in Brand Kit and review the budget before enabling paid generation.",
  ],
  [
    "Content Planner",
    "Open a brief to change the caption, choose a time or reuse a private file. Saving with media sends it to the inbox.",
  ],
  [
    "Approval Inbox",
    "Owners, admins and managers review content and schedule up to 30 per calendar month. Reserve the rest for later. Publishing is manual.",
  ],
  [
    "Overview",
    "Check the next seven days or switch to recorded views. Select a status card to filter posts.",
  ],
  [
    "Content",
    "Choose New post, set channels and captions, then save a draft. Owners, admins and managers can edit. Viewers have read-only access.",
  ],
  [
    "Media library",
    "Upload to a folder such as Marketing/Reels. Choose that file in Shared media when editing a post, or paste a Drive link.",
  ],
  [
    "Campaigns",
    "Use a consistent campaign name across posts to group them here.",
  ],
  [
    "Tasks",
    "Enter a task, choose its assignee and select Add task. Tick the box when done.",
  ],
  [
    "Content",
    "Change a draft to In review. An editor can open it and approve it. This does not publish the post.",
  ],
  [
    "Calendar",
    "Select a day to plan a post in Malaysia time. Copy the caption and schedule in Meta Business Suite or YouTube Studio before marking Scheduled.",
  ],
  [
    "Analytics",
    "Mark a live post Published and add the published link. Open it here to enter performance snapshots.",
  ],
  [
    "Team",
    "Owners and admins can invite members, change roles, disable access and delete members. Share codes privately. Team members choose Use invitation at sign-in.",
  ],
  [
    "Settings",
    "Edit your username under My profile. Export a backup of posts and tasks or import an earlier Studio backup into an empty board. Media files stay in private storage.",
  ],
];
function Profile({
  name,
  email,
  reload,
}: {
  name: string;
  email: string;
  reload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [issue, setIssue] = useState("");
  const value = draft ?? name;
  return (
    <form
      className="box profile"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        setIssue("");
        setMessage("");
        try {
          await api("profile", { name: value.trim() });
          await reload();
          setDraft(null);
          setMessage("Username saved.");
        } catch (err) {
          setIssue((err as Error).message);
        } finally {
          setPending(false);
        }
      }}
    >
      <h2>My profile</h2>
      <p>
        You sign in with {email}. Your username appears on the dashboard, team
        list and assigned tasks.
      </p>
      <label>
        Username
        <input
          required
          maxLength={60}
          autoComplete="nickname"
          disabled={pending}
          value={value}
          onChange={(e) => {
            setDraft(e.target.value);
            setMessage("");
            setIssue("");
          }}
        />
      </label>
      <div className="actions">
        <button
          className="primary"
          disabled={pending || !value.trim() || value.trim() === name}
        >
          {pending ? "Saving…" : "Save username"}
        </button>
        {draft !== null && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setDraft(null);
              setIssue("");
            }}
          >
            Cancel
          </button>
        )}
        {message && <span role="status">{message}</span>}
      </div>
      {issue && <p role="alert">{issue}</p>}
    </form>
  );
}
export default function Studio() {
  const showDialog = useDialog();
  const [data, set] = useState<Data>(),
    [msg, say] = useState(""),
    [loading, wait] = useState(true),
    [busy, lock] = useState(false);
  const [page, select] = useState("Overview"),
    [fold, collapse] = useState(false),
    [mobile, toggle] = useState(false),
    [filter, filterBy] = useState(""),
    [current, edit] = useState<Post>(),
    [step, tour] = useState(-1),
    [welcome, show] = useState(false);
  const ref = useRef<HTMLDialogElement>(null),
    origin = useRef("Overview");
  async function reload() {
    try {
      const d = await api("workspace");
      set(d);
      say("");
    } catch (err) {
      set(undefined);
      const m = (err as Error).message;
      say(m.startsWith("Sign in") ? "" : m);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (location.hash === "#profile") select("My profile");
    if (location.hash === "#inbox") select("Approval Inbox");
    if (location.hash === "#content") {
      select("Content");
      filterBy("In review");
    }
    collapse(localStorage.studioFold === "1");
    show(!localStorage.studioGuideSeen);
    reload();
  }, []);
  useEffect(() => {
    if (current || step >= 0) ref.current?.showModal();
    else ref.current?.close();
  }, [current, step]);
  useEffect(() => {
    if (!data || current || busy || step >= 0) return;
    const tick = setInterval(() => {
      if (
        !document.hidden &&
        !document.querySelector("dialog[open]") &&
        !document.querySelector("input:focus,textarea:focus,select:focus")
      )
        api("workspace")
          .then((d) =>
            set((old) => (old && old.version <= d.version ? d : old)),
          )
          .catch(() => set(undefined));
    }, 30000);
    return () => clearInterval(tick);
  }, [data, current, busy, step]);
  function go(s: string) {
    if (
      s === "My profile" ||
      ["#profile", "#inbox", "#content"].includes(location.hash)
    )
      history.replaceState(
        history.state,
        "",
        location.pathname +
          location.search +
          (s === "My profile" ? "#profile" : ""),
      );
    select(s);
    toggle(false);
    filterBy("");
    scrollTo(0, 0);
  }
  function guide(i: number) {
    localStorage.studioGuideSeen = "1";
    show(false);
    if (step < 0) origin.current = page;
    if (i >= steps.length || i < 0) {
      tour(-1);
      go(origin.current);
    } else {
      tour(i);
      go(steps[i][0]);
    }
  }
  async function save(d: Data, message: string) {
    if (busy) return;
    lock(true);
    try {
      await api("workspace", {
        posts: d.posts,
        tasks: d.tasks,
        version: d.version,
        message,
      });
      edit(undefined);
      await reload();
    } catch (err) {
      const m = (err as Error).message;
      if (m.includes("saved first")) {
        await reload();
        edit(undefined);
      }
      say(m);
    } finally {
      lock(false);
    }
  }
  const queue = useQueue(data, sections.includes(page));
  function visit(target: string) {
    go(target === "content" ? "Content" : "Approval Inbox");
    if (target === "content") filterBy("In review");
    void reload();
    void queue.refresh(true);
  }
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    function receive(event: MessageEvent) {
      if (event.data?.type !== "studio-review") return;
      if (document.querySelector("dialog[open]") || busy) {
        say(
          "New content is ready. Finish your current work, then open Notifications.",
        );
        return;
      }
      visit(event.data.target);
    }
    navigator.serviceWorker.addEventListener("message", receive);
    return () =>
      navigator.serviceWorker.removeEventListener("message", receive);
  }, [busy, queue.refresh]);
  if (loading) return <Skeleton startup />;
  if (!data) return <Login reload={reload} error={msg} />;
  const d = data,
    can = d.user.role !== "viewer";
  function create(date?: string) {
    edit({
      id: 0,
      channels: [...channels],
      date: date ? date + "T18:00" : "",
      art: "",
      title: "",
      status: "Draft",
      caption: "",
      campaign: "",
      file: "",
      drive: "",
      url: "",
      history: [],
    });
  }
  const error = msg && (
    <div role="alert">
      {msg}
      <button onClick={() => say("")}>×</button>
    </div>
  );
  return (
    <MotionConfig reducedMotion="user">
      <div className={fold ? "folded" : ""}>
        <aside id="nav" className={mobile ? "open" : ""}>
          <div className="brand">
            <img
              className="wideMark"
              src="/aces8-studio-hrz-icon.webp"
              alt="ACES8 Studio"
            />
            <img
              className="smallMark"
              src="/aces8-studio-logo.webp"
              alt="ACES8 Studio"
            />
            <button className="mobile" onClick={() => toggle(false)}>
              ✕
            </button>
          </div>
          {pages.map((s, i) => {
            const Icon = icons[i];
            return (
              <div key={s}>
                {headings[i] && <small>{headings[i]}</small>}
                <button
                  title={s}
                  aria-label={s}
                  className={page === s ? "active" : ""}
                  onClick={() => go(s)}
                >
                  <Icon />
                  <span>{s}</span>
                </button>
              </div>
            );
          })}
          <button
            title="Sign out"
            style={{ marginTop: "auto" }}
            onClick={async () => {
              try {
                await api("logout", {
                  endpoint: localStorage.studioPushEndpoint,
                });
                localStorage.removeItem("studioPushEndpoint");
                location.replace("/");
              } catch {
                say("Could not sign out. Please retry.");
              }
            }}
          >
            <LogOut />
            <span>Sign out</span>
          </button>
        </aside>
        <div id="shade" onClick={() => toggle(false)} />
        <main>
          <header>
            <div className="row">
              <button
                className="mobile"
                aria-label="Open menu"
                onClick={() => toggle(true)}
              >
                <Menu />
              </button>
              <button
                id="fold"
                aria-label="Toggle sidebar"
                onClick={() => {
                  localStorage.studioFold = fold ? "0" : "1";
                  collapse(!fold);
                }}
              >
                <PanelLeft />
              </button>
              <b>{page}</b>
            </div>
            <div className="row">
              {can && <Notifications data={d} visit={visit} />}
              <button
                aria-label="Refresh"
                onClick={() => {
                  void reload();
                  if (sections.includes(page)) void queue.refresh(true);
                }}
              >
                <RefreshCw />
              </button>
              <button id="guide" onClick={() => guide(0)}>
                Take tour
              </button>
              <button
                className="avatar"
                title="My profile"
                aria-label="My profile"
                onClick={() => go("My profile")}
              >
                {Array.from(d.user.name).slice(0, 2).join("").toUpperCase()}
              </button>
            </div>
          </header>
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="wrap"
            id="view"
          >
            <div className="row between">
              <div>
                <h1>
                  {page === "Overview" ? "Welcome, " + d.user.name : page}
                </h1>
                <p>
                  {today()} · MYT ·{" "}
                  {d.user.id === "owner" ? "Owner" : d.user.role}
                  {(page === "Settings" || page === "My profile") &&
                    process.env.NEXT_PUBLIC_VERCEL_ENV && (
                      <>
                        {" "}
                        · {process.env.NEXT_PUBLIC_VERCEL_ENV}{" "}
                        {process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(
                          0,
                          7,
                        )}
                      </>
                    )}
                </p>
              </div>
              {can &&
                !sections.includes(page) &&
                page !== "Settings" &&
                page !== "My profile" && (
                  <button className="primary" onClick={() => create()}>
                    <Plus />
                    New post
                  </button>
                )}
            </div>
            {welcome && page === "Overview" && (
              <div className="welcome row between">
                <b>Get to know your team workspace</b>
                <button onClick={() => guide(0)}>Start tour →</button>
                <button
                  onClick={() => {
                    show(false);
                    localStorage.studioGuideSeen = "1";
                  }}
                >
                  ✕
                </button>
              </div>
            )}
            {!current && error}
            {can && ["Overview", "Command Centre"].includes(page) && (
              <Balance key={page} />
            )}
            {page === "Overview" && <Monthly data={d} go={go} />}
            {sections.includes(page) ? (
              <Automation
                queue={queue}
                data={d}
                page={page}
                go={go}
                reload={reload}
              />
            ) : page === "Team" ? (
              <Team data={d} reload={reload} report={say} />
            ) : page === "Media library" ? (
              <Files data={d} reload={reload} report={say} />
            ) : page === "Settings" || page === "My profile" ? (
              <>
                <Profile
                  key={d.user.id}
                  name={d.user.name}
                  email={d.user.email}
                  reload={reload}
                />
                {page === "Settings" && (
                  <section className="box">
                    <h2>Workspace guide</h2>
                    <div id="manual">
                      {steps.map(([s, v], i) => (
                        <details key={i}>
                          <summary>
                            {i + 1}. {s}
                          </summary>
                          <p>{v}</p>
                        </details>
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(
                          new Blob(
                            [
                              JSON.stringify({
                                posts: d.posts,
                                tasks: d.tasks,
                              }),
                            ],
                            { type: "application/json" },
                          ),
                        );
                        a.download = "Studio-" + today() + ".json";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                      }}
                    >
                      Export JSON
                    </button>
                    {d.user.role === "admin" &&
                      !d.posts.length &&
                      !d.tasks.length && (
                        <label>
                          Import previous Studio backup
                          <input
                            type="file"
                            accept=".json"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (!f) return;
                              try {
                                const items = records.parse(
                                  JSON.parse(await f.text()),
                                );
                                showDialog({
                                  kind: "import",
                                  title: "Import this backup?",
                                  message:
                                    "These items will be visible to everyone in this workspace.",
                                  details: [
                                    ["Posts", String(items.posts.length)],
                                    ["Tasks", String(items.tasks.length)],
                                  ],
                                  action: "Import backup",
                                  accept: () =>
                                    save({ ...d, ...items }, "Imported backup"),
                                });
                              } catch {
                                say(
                                  "Invalid backup. Check post dates and links.",
                                );
                              }
                            }}
                          />
                        </label>
                      )}
                  </section>
                )}
              </>
            ) : (
              <Board
                reload={reload}
                data={d}
                page={page}
                go={go}
                open={edit}
                create={create}
                save={save}
                filter={filter}
                setFilter={filterBy}
              />
            )}
          </motion.div>
        </main>
        <dialog
          ref={ref}
          id={step >= 0 ? "walk" : "editor"}
          aria-label={step >= 0 ? "Studio tour" : "Studio post"}
          onCancel={() => (current ? edit(undefined) : guide(-1))}
        >
          {current ? (
            <>
              {error}
              <Editor
                p={current}
                data={d}
                busy={busy}
                close={() => edit(undefined)}
                save={(p) =>
                  save(
                    {
                      ...d,
                      posts: p
                        ? current.id
                          ? d.posts.map((v) => (v.id === p.id ? p : v))
                          : [...d.posts, p]
                        : d.posts.filter((v) => v.id !== current.id),
                    },
                    p ? "Saved " + p.title.slice(0, 160) : "Deleted post",
                  )
                }
              />
            </>
          ) : (
            step >= 0 && (
              <>
                <small>
                  {step + 1} of {steps.length}
                </small>
                <progress value={step + 1} max={steps.length} />
                <h2>{steps[step][0]}</h2>
                <p>{steps[step][1]}</p>
                <div className="actions">
                  <button onClick={() => guide(-1)}>Skip tour</button>
                  {step > 0 && (
                    <button onClick={() => guide(step - 1)}>Back</button>
                  )}
                  <button className="primary" onClick={() => guide(step + 1)}>
                    {step === steps.length - 1 ? "Finish" : "Next"}
                  </button>
                </div>
              </>
            )
          )}
        </dialog>
      </div>
    </MotionConfig>
  );
}
