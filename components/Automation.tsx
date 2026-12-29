import { locationLabel } from "../lib/folders";
import { useDialog } from "./StudioDialogs";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  ArrowRight,
  RotateCcw,
  Check,
  Pencil,
  CalendarCheck,
  X,
  ImageIcon,
  Video,
  Sparkles,
  Archive,
  Inbox,
  RefreshCw,
} from "lucide-react";
import { Schedule } from "./Schedule";
import { api } from "../lib/client";
import { channels, type Data } from "../lib/model";
import {
  localDay,
  monthCount,
  modelFor,
  setupIssue,
  usd,
  mediaKind,
  cap,
  type Candidate,
  type Desk,
  type Brief,
  type Rules,
} from "../lib/creative";
type Base = { data: Data; go: (page: string) => void };
export function Skeleton({ startup = false }: { startup?: boolean }) {
  return (
    <div
      className={startup ? "studioBoot" : undefined}
      role="status"
      aria-busy="true"
      aria-label={startup ? "Opening Studio" : "Loading content"}
    >
      {startup && (
        <div className="ghostNav" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      )}
      <div className="ghostPanel" aria-hidden="true">
        <i />
        <div>
          {[1, 2, 3, 4].map((n) => (
            <i key={n} />
          ))}
        </div>
        {[1, 2, 3, 4].map((n) => (
          <i key={n} />
        ))}
      </div>
    </div>
  );
}

// The keyed page transition remounts each view. Keep the shared queue above it.
export function useQueue(data: Data | undefined, active: boolean) {
  const scope = data && data.user.id + ":" + data.user.role;
  const [snapshot, show] = useState<{
    scope: string;
    desk?: Desk;
    error?: string;
  }>();
  const seq = useRef(0),
    pending = useRef<Promise<void> | undefined>(undefined),
    loaded = useRef(0);
  const refresh = useCallback(
    (force = false) => {
      if (!scope) return Promise.resolve();
      if (!force && pending.current) return pending.current;
      const id = ++seq.current;
      pending.current = api("creative")
        .then((desk: Desk) => {
          if (id !== seq.current) return;
          loaded.current = Date.now();
          show({ scope, desk });
        })
        .catch((e: Error) => {
          if (id !== seq.current) return;
          loaded.current = 0;
          show((old) => ({
            scope,
            desk: old?.scope === scope ? old.desk : undefined,
            error: e.message,
          }));
        })
        .finally(() => {
          if (id === seq.current) pending.current = undefined;
        });
      return pending.current;
    },
    [scope],
  );
  useEffect(() => {
    show(undefined);
    loaded.current = 0;
    void refresh();
    return () => {
      seq.current++;
      pending.current = undefined;
    };
  }, [refresh]);
  useEffect(() => {
    if (active && Date.now() - loaded.current > 10000) void refresh();
  }, [data, active, refresh]);
  return { ...(snapshot?.scope === scope ? snapshot : {}), refresh };
}
type Props = Base & {
  queue: ReturnType<typeof useQueue>;
  page: string;
  reload: () => Promise<void>;
};
const month = () => localDay().slice(0, 7);
function Preview({ file, kind }: { file: string; kind: string }) {
  const src = "/api/media/" + encodeURIComponent(file);
  return (
    <div className="acVisual">
      {!file ? (
        kind === "Image" ? (
          <ImageIcon />
        ) : (
          <Video />
        )
      ) : kind === "Video" ? (
        <video controls playsInline preload="metadata" src={src} />
      ) : (
        <img loading="lazy" alt="Candidate preview" src={src} />
      )}
    </div>
  );
}
export function Monthly({ data, go }: Base) {
  const used = monthCount(data.posts, month());
  return (
    <div className="acMonth">
      <CalendarCheck />
      <div className="grow">
        <b>
          {used} / {cap} approved this month
        </b>
        <progress value={used} max={cap} />
      </div>
      <button onClick={() => go("Command Centre")}>
        Command Centre <ArrowRight />
      </button>
    </div>
  );
}
function Editor({
  data,
  initial,
  save,
  items,
  cancel,
}: {
  data: Data;
  initial?: Candidate;
  save: (d: Brief) => void;
  items: Candidate[];
  cancel?: () => void;
}) {
  const [v, set] = useState<Brief>(
    initial || {
      kind: "Image",
      title: "",
      caption: "",
      channels: ["Instagram", "Facebook"],
      prompt: "",
      file: "",
      date: localDay(3) + "T18:00",
      note: "",
    },
  );
  const change = (patch: Partial<Brief>) => set({ ...v, ...patch });
  const uses = items.filter((i) => i.file === v.file && i.id !== initial?.id);
  return (
    <form
      className="box acForm"
      onSubmit={(e) => {
        e.preventDefault();
        save(v);
      }}
    >
      <h2>{initial ? "Edit candidate" : "New candidate"}</h2>
      <div className="acPair">
        <label>
          Format
          <select
            value={v.kind}
            onChange={(e) =>
              change({
                kind: e.target.value as Brief["kind"],
                file: "",
                channels:
                  e.target.value === "Image"
                    ? ["Instagram", "Facebook"]
                    : [...channels],
              })
            }
          >
            <option>Image</option>
            <option>Video</option>
          </select>
        </label>
        <label>
          Calendar time · MYT
          <input
            type="datetime-local"
            required
            value={v.date}
            onChange={(e) => change({ date: e.target.value })}
          />
        </label>
      </div>
      <label>
        Title
        <input
          required
          maxLength={180}
          value={v.title}
          onChange={(e) => change({ title: e.target.value })}
        />
      </label>
      <label>
        Reuse a private file
        <select
          value={v.file}
          onChange={(e) => change({ file: e.target.value })}
        >
          <option value="">No file · save a generation brief</option>
          {data.files
            .filter((f) => mediaKind(f.name) === v.kind)
            .map((f) => (
              <option value={f.id} key={f.id}>
                {f.name} · {locationLabel(f.folder)} ·{" "}
                {
                  items.filter((i) => i.file === f.id && i.id !== initial?.id)
                    .length
                }{" "}
                prior uses
              </option>
            ))}
        </select>
      </label>
      {v.file && (
        <>
          <Preview file={v.file} kind={v.kind} />
          <p>
            {uses.length
              ? "Also used in " +
                uses
                  .map((i) => i.title)
                  .slice(0, 4)
                  .join(", ")
              : "First use in this queue."}{" "}
            The original file will be attached unchanged.
          </p>
        </>
      )}
      <label>
        Generation prompt
        <textarea
          rows={4}
          required={!v.file}
          minLength={3}
          maxLength={2500}
          value={v.prompt}
          onChange={(e) => change({ prompt: e.target.value })}
        />
      </label>
      <label>
        Caption
        <textarea
          rows={3}
          required={!!v.file}
          maxLength={4000}
          value={v.caption}
          onChange={(e) => change({ caption: e.target.value })}
        />
      </label>
      <div className="acActions">
        {channels
          .filter((c) => v.kind === "Video" || c !== "YouTube")
          .map((c) => (
            <label key={c}>
              <input
                type="checkbox"
                checked={v.channels.includes(c)}
                onChange={(e) =>
                  change({
                    channels: e.target.checked
                      ? [...v.channels, c]
                      : v.channels.filter((s) => s !== c),
                  })
                }
              />{" "}
              {c}
            </label>
          ))}
      </div>
      <label>
        Rights and production notes
        <input
          maxLength={500}
          value={v.note}
          onChange={(e) => change({ note: e.target.value })}
        />
      </label>
      <div className="acActions">
        <button className="primary" disabled={!v.channels.length}>
          {v.file ? "Send to approval" : "Save brief"}
        </button>
        {cancel && (
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
function Setup({
  connections,
  rules,
  page,
  save,
  owner,
}: {
  rules: Rules;
  connections: { key: boolean; storage: boolean; cron: boolean };
  page: string;
  save: (r: Rules) => void;
  owner: boolean;
}) {
  const showDialog = useDialog();
  const [r, set] = useState(rules);
  const issue = r.active
    ? setupIssue(connections.key, connections.storage, {
        cron: connections.cron,
        budget: r.budget,
      })
    : "";
  const change = (p: Partial<Rules>) => set({ ...r, ...p });
  const daily =
    (r.copywriter ? (r.images + r.videos) * 10 : 0) +
    r.images * 12 +
    modelFor("Video", r).cost * r.videos;
  return (
    <form
      className="box acForm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!r.active) return save(r);
        if (issue) return;
        showDialog({
          kind: "billing",
          title: rules.active
            ? "Update paid generation?"
            : "Enable daily paid generation?",
          message:
            "WaveSpeed charges for generation. Studio uses estimates to limit requests. Actual charges may differ.",
          details: [
            ["Daily batch", r.images + " images · " + r.videos + " videos"],
            ["Estimated per day", "USD " + usd(daily).slice(1)],
            ["Monthly estimate cap", "USD " + r.budget.toFixed(2)],
          ],
          action: rules.active ? "Save changes" : "Enable generation",
          accept: () => save(r),
        });
      }}
    >
      <fieldset disabled={!owner}>
        {page === "Brand Kit" ? (
          <>
            <img
              src="/aces8-studio-hrz-icon.webp"
              alt="ACES8 Studio"
              className="acLogo"
            />
            <h2>Creative direction</h2>
            <p>
              Applied to new daily briefs. Store approved footage and logos in
              Media library. Logos are not automatically composited.
            </p>
            <label>
              Subjects · one per line
              <textarea
                required
                rows={7}
                value={r.topics}
                onChange={(e) => change({ topics: e.target.value })}
              />
            </label>
            <label>
              Art direction
              <textarea
                required
                rows={4}
                value={r.style}
                onChange={(e) => change({ style: e.target.value })}
              />
            </label>
            <label>
              Restrictions
              <textarea
                rows={3}
                value={r.avoid}
                onChange={(e) => change({ avoid: e.target.value })}
              />
            </label>
          </>
        ) : page === "Social Accounts" ? (
          <>
            <h2>Publishing destinations</h2>
            <p>
              Record the official handles for your team. Publish approved files
              manually in the platform tools.
            </p>
            {channels.map((c) => (
              <label key={c}>
                {c}
                <input
                  placeholder="@handle"
                  maxLength={100}
                  value={r.accounts[c]}
                  onChange={(e) =>
                    change({ accounts: { ...r.accounts, [c]: e.target.value } })
                  }
                />
              </label>
            ))}
          </>
        ) : (
          <>
            <h2>Daily production</h2>
            <p>
              Generate new briefs at 1 am MYT and check outputs at 3 am. The
              exact start time depends on the hosting plan.
            </p>
            <div className="acPair">
              {(["images", "videos", "buffer", "budget"] as const).map(
                (k, i) => (
                  <label key={k}>
                    {
                      [
                        "Images per day",
                        "Videos per day",
                        "Days ahead",
                        "Monthly estimate cap · USD",
                      ][i]
                    }
                    <input
                      required
                      type="number"
                      min={[3, 2, 1, 0][i]}
                      max={[6, 4, 28, 10000][i]}
                      step={i === 3 ? 0.01 : 1}
                      value={r[k]}
                      onChange={(e) => change({ [k]: Number(e.target.value) })}
                    />
                  </label>
                ),
              )}
              <label>
                Suggested time · MYT
                <input
                  type="time"
                  required
                  value={r.time}
                  onChange={(e) => change({ time: e.target.value })}
                />
              </label>
              <label>
                Wan 2.2 · 5 seconds
                <select
                  value={r.quality}
                  onChange={(e) =>
                    change({ quality: e.target.value as Rules["quality"] })
                  }
                >
                  <option>720p</option>
                  <option>480p</option>
                </select>
              </label>
            </div>
            <label>
              <input
                type="checkbox"
                checked={r.copywriter}
                onChange={(e) => change({ copywriter: e.target.checked })}
              />{" "}
              Use WaveSpeed AI for daily captions and scene prompts
            </label>
            <p>
              Optional. Sends the visual brief to DeepSeek V4 Flash via
              WaveSpeed during automatic runs. Reserves US$0.01 per brief for
              text. Otherwise Studio uses Brand Kit templates.
            </p>
            <p>
              FLUX Dev images and Wan video · {usd(daily)} per day ·{" "}
              {usd(daily * 30)} per 30 days. Estimates include one attempt per
              brief. Actual provider charges may vary.
            </p>
            <label>
              <input
                type="checkbox"
                checked={r.active}
                onChange={(e) => change({ active: e.target.checked })}
              />{" "}
              Enable daily paid generation
            </label>
            <p>
              Manual runs require separate confirmation. Zero budget blocks all
              generation. Owners, admins and managers share 30 approvals per
              calendar month.
            </p>
          </>
        )}
        {owner && issue && (
          <div role="alert">
            {issue} Turn off daily paid generation to save other settings.
          </div>
        )}
        {owner && (
          <button disabled={!!issue} className="primary">
            Save changes
          </button>
        )}
      </fieldset>
      {!owner && <p>Only owners and admins can change these settings.</p>}
    </form>
  );
}
type Decision = {
  item: Candidate;
  action: "approve" | "reject" | "generate" | "view";
  quote?: string;
};
function DecisionDialog({
  decision,
  dismiss,
  submit,
  posts,
  busy,
  error,
  generate,
}: {
  decision: Decision;
  dismiss: () => void;
  submit: (extra: object) => void;
  posts: Data["posts"];
  busy: boolean;
  error: string;
  generate?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [checked, check] = useState(false);
  const [schedule, choose] = useState(false);
  const { item, action, quote } = decision;
  const approval = action === "approve",
    rejection = action === "reject",
    view = action === "view";
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
    dialog.current?.querySelector("h2")?.focus();
  }, [schedule, action]);
  return (
    <dialog
      className="acDecision"
      ref={dialog}
      aria-labelledby="decisionTitle"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) dismiss();
      }}
    >
      <div className="acLine">
        <h2 tabIndex={-1} id="decisionTitle">
          {schedule
            ? "Choose date & time"
            : approval
              ? "Review post"
              : view
                ? "Post details"
                : rejection
                  ? "Reject this post?"
                  : "Confirm paid generation"}
        </h2>
        <button
          type="button"
          disabled={busy}
          aria-label="Close dialog"
          onClick={dismiss}
        >
          <X />
        </button>
      </div>
      {schedule ? (
        <Schedule
          item={item}
          posts={posts}
          busy={busy}
          error={error}
          back={() => choose(false)}
          confirm={(date) => submit({ checked, date })}
        />
      ) : (
        <form
          key={action}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || view) return;
            if (approval) {
              if (checked) choose(true);
              return;
            }
            submit(
              rejection
                ? { note: new FormData(e.currentTarget).get("note") }
                : {},
            );
          }}
        >
          <div className="acReviewBody">
            {item.file && <Preview file={item.file} kind={item.kind} />}
            <div>
              <h3>{item.title}</h3>
              <div className="acReviewDate">
                <CalendarCheck />
                {item.state === "Approved" ? "Scheduled" : "Proposed"} ·{" "}
                {item.date.replace("T", " ")} MYT
              </div>
              <p>{item.channels.join(" · ")}</p>
              <p className="acCaption">{item.caption}</p>
              {view && (
                <>
                  <p>
                    {item.kind} · {item.state}
                  </p>
                  <details open={!item.file}>
                    <summary>Generation prompt</summary>
                    <p>{item.prompt}</p>
                  </details>
                  {item.issue && <p role="alert">{item.issue}</p>}
                </>
              )}
              {item.note && <small>{item.note}</small>}
            </div>
          </div>
          {approval ? (
            <>
              <p>
                Choose a date and time next. Approval is saved when you confirm
                the schedule.
              </p>
              <label className="acClearance">
                <input
                  type="checkbox"
                  required
                  checked={checked}
                  onChange={(e) => check(e.target.checked)}
                />
                I’ve verified media rights, platform eligibility and the
                caption.
              </label>
            </>
          ) : rejection ? (
            <label>
              Reason for rejection (optional)
              <textarea
                name="note"
                rows={3}
                maxLength={500}
                defaultValue={item.note}
              />
            </label>
          ) : (
            <p>{quote}</p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="acActions">
            <button type="button" disabled={busy} onClick={dismiss}>
              {view ? "Close" : "Cancel"}
            </button>
            {view ? (
              generate && (
                <button
                  className="primary"
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    generate();
                  }}
                >
                  Generate from brief
                </button>
              )
            ) : (
              <button
                type="submit"
                className={rejection ? "acDanger" : "primary"}
                disabled={busy || (approval && !checked)}
              >
                {approval
                  ? "Approve & choose time"
                  : rejection
                    ? "Reject post"
                    : "Generate with WaveSpeed"}
              </button>
            )}
          </div>
        </form>
      )}
    </dialog>
  );
}

function Thumbnail({ item }: { item: Candidate }) {
  const [fallback, setFallback] = useState(false);
  const src = "/api/media/" + encodeURIComponent(item.file);
  return (
    <span className="acThumb">
      {!item.file ? (
        item.kind === "Video" ? (
          <Video />
        ) : (
          <ImageIcon />
        )
      ) : item.kind === "Video" ? (
        <video muted playsInline preload="metadata" src={src} />
      ) : (
        <img
          alt=""
          loading="lazy"
          src={src + (fallback ? "" : "?size=thumb")}
          onError={() => setFallback(true)}
        />
      )}
    </span>
  );
}
export function Automation({ data, page, go, reload, queue }: Props) {
  const { desk, refresh } = queue,
    [busy, lock] = useState(false),
    [message, say] = useState(""),
    [err, fail] = useState(""),
    [decision, decide] = useState<Decision>(),
    [edit, open] = useState<Candidate>(),
    [filter, select] = useState("All"),
    [limit, more] = useState(24),
    [period, choose] = useState(month()),
    [search, find] = useState("");
  const owner = data.user.role === "admin",
    can = data.user.role !== "viewer";
  const notice = (
    <>
      {queue.error && (
        <div role="alert">
          {queue.error}{" "}
          <button onClick={() => void refresh(true)}>Retry</button>
        </div>
      )}
      {err && <div role="alert">{err}</div>}
      {message && (
        <p role="status" className="acToast">
          {message}
        </p>
      )}
    </>
  );
  async function act(action: string, item?: Candidate, extra: object = {}) {
    if (busy) return;
    lock(true);
    fail("");
    say("");
    try {
      const res = await api("creative", {
        action,
        id: item?.id,
        rev: item?.rev,
        ...extra,
      });
      await Promise.all([
        refresh(true),
        [
          "approve",
          "collect",
          "save",
          "reject",
          "restore",
          "reserve",
          "generate",
        ].includes(action)
          ? reload()
          : undefined,
      ]);
      open(undefined);
      decide(undefined);
      say(res.message);
      window.scrollTo(0, 0);
    } catch (e) {
      fail((e as Error).message);
      window.scrollTo(0, 0);
    } finally {
      lock(false);
    }
  }
  if (!desk) return queue.error ? notice : <Skeleton />;
  const { rules: r, items, runs } = desk;
  const pending = items.filter((i) => i.state === "Review"),
    held = items.filter((i) => i.state === "Reserve"),
    today = items.filter((i) => i.day === localDay());
  const used = monthCount(data.posts, period),
    monthly = runs.filter((i) => i.day.startsWith(period)),
    spent = monthly.reduce((a, b) => a + b.cost, 0);
  const picker = (
    <input
      aria-label="Reporting month"
      className="acPicker"
      type="month"
      value={period}
      onChange={(e) => choose(e.target.value || month())}
    />
  );
  const planButton = can && (
    <button className="primary" onClick={() => act("plan")}>
      <Sparkles />
      Plan today’s briefs
    </button>
  );
  const collectButton = (owner || desk.videoTester) && (
    <button onClick={() => act("collect")} disabled={!desk.key}>
      <RefreshCw />
      Check results
    </button>
  );
  const inbox = page === "Approval Inbox",
    reserve = page === "Content Reserve";
  const matches = items.filter(
    (i) =>
      (inbox
        ? i.state === "Review"
        : reserve
          ? i.state === "Reserve"
          : filter === "All" || i.state === filter) &&
      [i.title, i.caption, i.kind]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  function generate(i: Candidate) {
    const rate = modelFor(i.kind, r);
    if (!desk!.key || !data.storage || !r.budget) {
      go("Integrations");
      return;
    }
    decide({
      action: "generate",
      item: i,
      quote: `Send this prompt to WaveSpeed using ${rate.model}? Estimated cost ${usd(rate.cost)}. The existing file stays in the Media library.`,
    });
  }
  function actions(i: Candidate) {
    const editable = can && !["Generating", "Approved"].includes(i.state);
    return (
      <div className="acRowButtons">
        {editable && (
          <>
            {["Review", "Reserve"].includes(i.state) && (
              <button
                title="Approve"
                aria-label="Approve"
                className="primary"
                onClick={() => decide({ action: "approve", item: i })}
              >
                <Check />
              </button>
            )}
            {i.state !== "Rejected" && (
              <button
                title="Reject"
                aria-label="Reject"
                className="acReject"
                onClick={() => decide({ action: "reject", item: i })}
              >
                <X />
              </button>
            )}
            {["Reserve", "Rejected"].includes(i.state) && (
              <button
                title="Restore"
                aria-label="Restore"
                onClick={() => act("restore", i)}
              >
                <RotateCcw />
              </button>
            )}
            <button
              title="Edit"
              aria-label="Edit"
              onClick={() => {
                open(i);
                say("");
                fail("");
                window.scrollTo(0, 0);
              }}
            >
              <Pencil />
            </button>
          </>
        )}
        {i.state === "Approved" && (
          <button
            title="Calendar"
            aria-label="Calendar"
            onClick={() => go("Calendar")}
          >
            <CalendarCheck />
          </button>
        )}
      </div>
    );
  }
  const performance = page === "AI Performance";
  const monthItems = items.filter((i) => i.day.startsWith(period));
  return (
    <div className="acDesk">
      {notice}
      {decision && (
        <DecisionDialog
          decision={decision}
          posts={data.posts}
          busy={busy}
          error={err}
          generate={
            (owner ||
              (desk.videoTester &&
                decision.item.slot == null &&
                decision.item.kind === "Video" &&
                decision.item.state === "Draft" &&
                !desk.runs.some((run) => run.job === decision.item.id))) &&
            !decision.item.file &&
            ["Draft", "Failed"].includes(decision.item.state)
              ? () => generate(decision.item)
              : undefined
          }
          dismiss={() => {
            decide(undefined);
            fail("");
          }}
          submit={(extra) => {
            void act(decision.action, decision.item, extra);
          }}
        />
      )}
      <fieldset disabled={busy} aria-busy={busy}>
        {page === "Command Centre" ? (
          <>
            <section className="acHero">
              <div>
                <small>DAILY PRODUCTION · MYT</small>
                <h2>
                  {r.images} images &nbsp;·&nbsp; {r.videos} videos
                </h2>
                <p>
                  {today.length} candidates created today ·{" "}
                  {r.active
                    ? "Daily generation enabled"
                    : "Paid automation paused"}
                </p>
              </div>
              <div className="acActions">
                {planButton}
                <button onClick={() => go("Automation Rules")}>
                  Edit rules
                </button>
              </div>
            </section>
            <div className="acGrid">
              {[
                ["Approval Inbox", pending.length, Inbox],
                ["Content Reserve", held.length, Archive],
                [
                  "Calendar",
                  monthCount(data.posts, month()) + " / 30",
                  CalendarCheck,
                  X,
                ],
              ].map(([name, n, Icon]: any) => (
                <button
                  className="box acStat"
                  key={name}
                  onClick={() => go(name)}
                >
                  <Icon />
                  <strong>{n}</strong>
                  {name === "Calendar" ? "Approved this month" : name}
                  <ArrowRight />
                </button>
              ))}
            </div>
            <section className="box">
              <div className="row between">
                <h2>Production queue</h2>
                {collectButton}
              </div>
              <p>
                Plan briefs without spending credits. Review the prompts in
                Content Planner, generate a new asset or attach existing
                footage.
              </p>
              {[
                "Draft",
                "Generating",
                "Review",
                "Reserve",
                "Failed",
                "Rejected",
              ].map((s) => (
                <div className="acLine" key={s}>
                  <b>{s}</b>
                  <progress
                    max={items.length || 1}
                    value={items.filter((i) => i.state === s).length}
                  />
                  <b>{items.filter((i) => i.state === s).length}</b>
                </div>
              ))}
              <div className="acActions">
                <button onClick={() => go("Content Planner")}>
                  Open planner →
                </button>
                <button onClick={() => go("Integrations")}>
                  Check connections →
                </button>
              </div>
            </section>
          </>
        ) : page === "Integrations" ? (
          <section className="box">
            <h2>Production connections</h2>
            {(
              [
                ["Neon PostgreSQL", true],
                ["Private Vercel Blob", data.storage],
                ["WaveSpeed · WAVESPEED_API_KEY", desk.key],
                ["Daily scheduler · CRON_SECRET", desk.cron],
                ["Generation budget", r.budget > 0],
              ] as const
            ).map(([key, ready]) => (
              <div className="acLine" key={key}>
                <b>{key}</b>
                <span>{ready ? "Configured" : "Setup needed"}</span>
              </div>
            ))}
            <p>
              Add missing secrets under Production in Vercel, then redeploy. Use
              a random scheduler secret. Never paste credentials into creative
              briefs. Configuration checks only confirm presence.
            </p>
            <div className="acActions">
              {owner && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href="https://vercel.com/johnnykhr/aces8_studio/settings/environment-variables"
                >
                  Vercel settings ↗
                </a>
              )}
              <button onClick={() => go("Automation Rules")}>
                Automation Rules →
              </button>
            </div>
          </section>
        ) : ["Brand Kit", "Social Accounts", "Automation Rules"].includes(
            page,
          ) ? (
          <Setup
            key={desk.version}
            connections={{
              key: desk.key,
              storage: data.storage,
              cron: desk.cron,
            }}
            page={page}
            owner={owner}
            rules={r}
            save={(rules) =>
              act("rules", undefined, { rules, version: desk.version })
            }
          />
        ) : performance || page === "Generation Costs" ? (
          <section className="box">
            <div className="row between">
              <h2>
                {performance ? "Creative outcomes" : "Estimated spend · USD"}
              </h2>
              {picker}
            </div>
            {performance ? (
              <>
                <p>
                  {used} / 30 calendar slots filled. Outcomes below follow
                  candidates created in the selected month.
                </p>
                {["Image", "Video"].map((kind) => {
                  const group = monthItems.filter((i) => i.kind === kind);
                  const approved = group.filter((i) => i.state === "Approved");
                  return (
                    <div key={kind} className="acLine">
                      <b>{kind}</b>
                      <span>
                        {approved.length} of {group.length} approved ·{" "}
                        {group.filter((i) => i.state === "Rejected").length}{" "}
                        rejected ·{" "}
                        {data.posts
                          .filter((p) =>
                            approved.some((i) => i.postid === p.id),
                          )
                          .reduce(
                            (n, p) => n + Number(p.history.at(-1)?.views || 0),
                            0,
                          )}{" "}
                        recorded views
                      </span>
                    </div>
                  );
                })}
              </>
            ) : (
              <>
                <p>
                  {usd(spent)} estimated across {monthly.length} attempts.
                  Current monthly cap {usd(r.budget * 1000)}. Failed and
                  uncertain submissions count toward the limit. Check provider
                  invoices for actual charges.
                </p>
                <progress max={r.budget * 1000 || 1} value={spent} />
                {monthly.map((v, i) => (
                  <div className="acLine" key={i}>
                    <b>
                      {v.day} · {v.model}
                    </b>
                    <span>
                      {v.status} · {usd(v.cost)}
                    </span>
                  </div>
                ))}
              </>
            )}
          </section>
        ) : edit || page === "Creative Studio" ? (
          can ? (
            <Editor
              key={edit?.id || message}
              initial={edit}
              data={data}
              items={items}
              cancel={edit ? () => open(undefined) : undefined}
              save={(brief) =>
                act("save", edit, {
                  brief: {
                    ...brief,
                    prompt: brief.prompt.trim() || brief.title + " · reuse",
                  },
                })
              }
            />
          ) : (
            <p>Ask an editor to create a candidate.</p>
          )
        ) : (
          <>
            <div className="acToolbar">
              <input
                placeholder="Find a candidate"
                aria-label="Search candidates"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              {!inbox && !reserve && (
                <>
                  <select
                    aria-label="Filter by status"
                    value={filter}
                    onChange={(e) => select(e.target.value)}
                  >
                    {[
                      "All",
                      "Draft",
                      "Generating",
                      "Review",
                      "Reserve",
                      "Approved",
                      "Rejected",
                      "Failed",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  {planButton}
                  {collectButton}
                </>
              )}
            </div>
            {inbox && <Monthly data={data} go={go} />}
            {reserve && (
              <p>
                Bring an idea back for review or edit its proposed date. Nothing
                here is scheduled.
              </p>
            )}
            {!matches.length && (
              <section className="box acEmpty">
                <Inbox />
                <h2>
                  {search || filter !== "All"
                    ? "No matches"
                    : inbox
                      ? "All caught up"
                      : reserve
                        ? "No saved candidates yet"
                        : "Your planner is empty"}
                </h2>
                <p>
                  {inbox
                    ? "Finished files arrive here for approval."
                    : reserve
                      ? "No reserved candidates."
                      : "Plan today’s briefs or create a candidate with your own footage."}
                </p>
                <button
                  onClick={() =>
                    go(inbox || reserve ? "Content Planner" : "Creative Studio")
                  }
                >
                  {inbox || reserve ? "Open planner" : "Open Creative Studio"} →
                </button>
              </section>
            )}
            {matches.length > 0 &&
              (reserve ? (
                <div className="acCards">
                  {matches.slice(0, limit).map((i) => (
                    <article key={i.id} className="box">
                      <div className="acLine">
                        <small>
                          {i.kind} · {i.day}
                        </small>
                        <b className="acBadge">{i.state}</b>
                      </div>
                      {i.file && <Preview file={i.file} kind={i.kind} />}
                      <h2>{i.title}</h2>
                      <p>
                        {i.date.replace("T", " ")} MYT ·{" "}
                        {i.channels.join(" / ")}
                      </p>
                      <p className="acCaption">{i.caption}</p>
                      {actions(i)}
                    </article>
                  ))}
                </div>
              ) : (
                <div className="acTableWrap">
                  <table className="acTable" aria-label={page}>
                    <thead>
                      <tr>
                        {[
                          "Thumbnail",
                          "Title",
                          "Post type",
                          "Status",
                          "Actions",
                        ].map((h) => (
                          <th key={h} scope="col">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matches.slice(0, limit).map((i) => (
                        <tr
                          key={i.id}
                          onClick={(e) => {
                            if (
                              !(e.target as Element).closest(
                                "button,a,input,video[controls]",
                              )
                            )
                              decide({ action: "view", item: i });
                          }}
                        >
                          <td>
                            <Thumbnail item={i} />
                          </td>
                          <th scope="row">
                            <button
                              type="button"
                              className="acOpenItem"
                              aria-haspopup="dialog"
                              onClick={() =>
                                decide({ action: "view", item: i })
                              }
                            >
                              {i.title}
                            </button>
                            <small>{i.channels.join(" · ")}</small>
                            {i.issue && <small role="alert">{i.issue}</small>}
                          </th>
                          <td>{i.kind}</td>
                          <td>
                            <span className="acBadge" data-state={i.state}>
                              {i.state}
                            </span>
                          </td>
                          <td>{actions(i)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            {matches.length > limit && (
              <button onClick={() => more(limit + 24)}>
                Show more · {matches.length - limit} remaining
              </button>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
