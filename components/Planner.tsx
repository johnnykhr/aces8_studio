import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  ImageIcon,
} from "lucide-react";
import { localDay, monthCount, cap, type Candidate } from "../lib/creative";
import type { Data, Post } from "../lib/model";
import { assetKind } from "./Composer";

export type PlanCard = {
  item: Candidate;
  postId?: number;
  version?: number;
  scheduled: boolean;
};
export function Planner({
  data,
  items,
  period,
  setMonth,
  open,
}: {
  data: Data;
  items: Candidate[];
  period: string;
  setMonth: (value: string) => void;
  open: (card: PlanCard, day?: string) => void;
}) {
  const today = localDay(),
    [drag, setDrag] = useState<PlanCard>(),
    [over, setOver] = useState(""),
    [term, search] = useState("");
  const can = data.user.role !== "viewer";
  const first = new Date(period + "-01T00:00:00Z");
  const month = (offset: number) =>
    new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1))
      .toISOString()
      .slice(0, 7);
  const start = (first.getUTCDay() + 6) % 7;
  const days = new Date(
    Date.parse(month(1) + "-01T00:00:00Z") - 86400000,
  ).getUTCDate();
  const asCard = (p: Post): PlanCard => ({
    postId: p.id,
    version: data.version,
    scheduled: p.status === "Scheduled",
    item: {
      id: "post-" + p.id,
      rev: 0,
      day: p.date.slice(0, 10),
      state: p.status === "Scheduled" ? "Approved" : "Review",
      issue: "",
      postid: p.id,
      title: p.title,
      caption: p.caption,
      prompt: p.prompt || "",
      note: p.note || "",
      file: p.file,
      channels: p.channels,
      date: p.date || today + "T18:00",
      kind:
        assetKind(data.files.find((f) => f.id === p.file)) === "Video"
          ? "Video"
          : "Image",
    },
  });
  const scheduled = data.posts
    .filter((p) => p.status === "Scheduled" && p.date.startsWith(period))
    .map(asCard)
    .sort((a, b) => a.item.date.localeCompare(b.item.date));
  const ready: PlanCard[] = [
    ...items
      .filter((i) => i.state === "Review")
      .map((item) => ({ item, scheduled: false })),
    ...data.posts
      .filter((p) => ["In review", "Approved"].includes(p.status) && p.file)
      .map(asCard),
  ];
  const matches = ready.filter(({ item }) =>
    [item.title, item.caption, ...item.channels]
      .join(" ")
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  );
  function clear() {
    setDrag(undefined);
    setOver("");
  }
  function tile(card: PlanCard) {
    const { item: i, scheduled } = card;
    const src = "/api/media/" + encodeURIComponent(i.file);
    return (
      <button
        key={i.id}
        type="button"
        className="planTile"
        draggable={can}
        onDragStart={(e) => {
          if (!can) return e.preventDefault();
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", i.id);
          setDrag(card);
        }}
        onDragEnd={clear}
        onClick={() => open(card)}
        title={
          i.title +
          " · " +
          i.channels.join(" · ") +
          " · " +
          i.date.replace("T", " ") +
          " MYT"
        }
      >
        <span className="planPhoto">
          {!i.file ? (
            <ImageIcon />
          ) : i.kind === "Video" ? (
            <video muted playsInline preload="metadata" src={src + "#t=0.1"} />
          ) : (
            <img
              draggable={false}
              loading="lazy"
              alt=""
              src={src + "?size=thumb"}
            />
          )}
        </span>
        <span className="planCopy">
          <b>{i.title}</b>
          <small>{i.channels.join(" · ")}</small>
          <time dateTime={i.date + "+08:00"}>
            {scheduled
              ? i.date.slice(11)
              : "Plan · " +
                i.date.slice(8, 10) +
                "/" +
                i.date.slice(5, 7) +
                " " +
                i.date.slice(11)}
          </time>
        </span>
      </button>
    );
  }
  return (
    <div className="planWrap">
      <section className="box planCalendar">
        <div className="acLine">
          <div>
            <h2 aria-live="polite">
              {first.toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
            </h2>
            <small>
              {scheduled.length} scheduled · {monthCount(data.posts, period)} /{" "}
              {cap} approved · MYT
            </small>
          </div>
          <div className="acActions">
            <button
              aria-label="Previous month"
              onClick={() => setMonth(month(-1))}
            >
              <ChevronLeft />
            </button>
            <button onClick={() => setMonth(today.slice(0, 7))}>Today</button>
            <button aria-label="Next month" onClick={() => setMonth(month(1))}>
              <ChevronRight />
            </button>
          </div>
        </div>
        {can && (
          <p>Drag a card onto a date or tap it to choose a date and time.</p>
        )}
        <div className="planScroll">
          <div className="planMonth">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <strong key={d}>{d}</strong>
            ))}
            {Array.from(
              { length: Math.ceil((start + days) / 7) * 7 },
              (_, n) => {
                const d = new Date(first.getTime() + (n - start) * 86400000)
                  .toISOString()
                  .slice(0, 10);
                const valid = d >= today && can;
                return (
                  <div
                    key={d}
                    className="planDay"
                    data-day={d}
                    data-out={!d.startsWith(period)}
                    data-today={d === today}
                    data-over={over === d}
                    onDragOver={(e) => {
                      if (drag && valid) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        setOver(d);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!(
                        e.relatedTarget instanceof Node &&
                        e.currentTarget.contains(e.relatedTarget)
                      ))
                        setOver("");
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (
                        valid &&
                        drag &&
                        e.dataTransfer.getData("text/plain") === drag.item.id
                      )
                        open(drag, d);
                      clear();
                    }}
                  >
                    <time dateTime={d}>{Number(d.slice(-2))}</time>
                    {scheduled
                      .filter((c) => c.item.date.startsWith(d))
                      .map(tile)}
                  </div>
                );
              },
            )}
          </div>
        </div>
      </section>
      <section className="box planReady">
        <div className="acLine">
          <h2>
            <CalendarDays /> Ready to schedule · {ready.length}
          </h2>
          <input
            type="search"
            aria-label="Search ready content"
            placeholder="Search ready content"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <div className="planGrid">{matches.map(tile)}</div>
        {!matches.length && (
          <p>
            {term ? "No matches." : "Posts sent for review will appear here."}
          </p>
        )}
      </section>
    </div>
  );
}
