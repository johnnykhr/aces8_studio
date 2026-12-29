import { motion, useReducedMotion } from "motion/react";
import { createPortal } from "react-dom";
import { useRef, useEffect, useState } from "react";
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
  approved?: boolean;
};
export function Planner({
  data,
  items,
  period,
  setMonth,
  open,
  drop,
}: {
  data: Data;
  items: Candidate[];
  period: string;
  setMonth: (value: string) => void;
  open: (card: PlanCard) => void;
  drop: (card: PlanCard, day: string) => Promise<void>;
}) {
  const today = localDay(),
    [ghost, showGhost] = useState<{ x: number; y: number; item: Candidate }>(),
    [over, setOver] = useState(""),
    [term, search] = useState("");
  const reduced = useReducedMotion();
  const [moving, move] = useState<{ id: string; day: string }>();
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
    approved: p.status === "Approved",
    item: {
      id: "post-" + p.id,
      placed: p.placed,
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
  const booked = data.posts
    .filter((p) => p.status === "Scheduled" && p.date.startsWith(period))
    .map(asCard)
    .sort((a, b) => a.item.date.localeCompare(b.item.date));
  const candidates: PlanCard[] = [
    ...items
      .filter((i) => i.state === "Review")
      .map((item) => ({ item, scheduled: false })),
    ...data.posts
      .filter((p) => ["In review", "Approved"].includes(p.status) && p.file)
      .map(asCard),
  ];
  const calendar = [
    ...booked,
    ...candidates.filter((c) => c.item.placed || c.item.id === moving?.id),
  ]
    .map((c) =>
      c.item.id === moving?.id
        ? {
            ...c,
            item: {
              ...c.item,
              placed: true,
              date: moving.day + c.item.date.slice(10),
            },
          }
        : c,
    )
    .filter((c) => c.item.date.startsWith(period))
    .sort((a, b) => a.item.date.localeCompare(b.item.date));
  const ready = candidates.filter(
    (c) => !c.item.placed && c.item.id !== moving?.id,
  );
  const matches = ready.filter(({ item }) =>
    [item.title, item.caption, ...item.channels]
      .join(" ")
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  );
  const pointer = useRef<{
    id: number;
    x: number;
    y: number;
    card: PlanCard;
    moving: boolean;
  } | null>(null);
  const suppress = useRef(false);
  function clear() {
    pointer.current = null;
    showGhost(undefined);
    setOver("");
  }
  function dayAt(x: number, y: number) {
    const day = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>(".planDay")?.dataset.day;
    return day && day >= localDay() ? day : "";
  }
  useEffect(() => {
    if (!ghost) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === "Escape") clear();
    };
    const scroll = setInterval(() => {
      const { x, y } = ghost;
      const delta = y < 100 ? -16 : y > innerHeight - 70 ? 16 : 0;
      if (delta) window.scrollBy(0, delta);
      const area = document
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>(".planScroll");
      if (area) {
        const bounds = area.getBoundingClientRect();
        area.scrollLeft +=
          x < bounds.left + 34 ? -12 : x > bounds.right - 34 ? 12 : 0;
      }
      setOver(dayAt(x, y));
    }, 35);
    window.addEventListener("keydown", cancel);
    return () => {
      clearInterval(scroll);
      window.removeEventListener("keydown", cancel);
    };
  }, [ghost]);
  function tile(card: PlanCard) {
    const { item: i, scheduled } = card;
    const src = "/api/media/" + encodeURIComponent(i.file);
    return (
      <motion.button
        layoutId={"planner-" + i.id}
        layout="position"
        transition={{ duration: reduced ? 0 : 0.28, ease: "easeOut" }}
        data-dragging={ghost?.item.id === i.id}
        data-proposed={!scheduled && !!i.placed}
        key={i.id}
        type="button"
        className="planTile"
        data-movable={can}
        onPointerDown={(e) => {
          if (!can || e.button !== 0 || !e.isPrimary) return;
          suppress.current = false;
          pointer.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            card,
            moving: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = pointer.current;
          if (!p || p.id !== e.pointerId) return;
          if (!p.moving && Math.hypot(p.x - e.clientX, p.y - e.clientY) < 7)
            return;
          p.moving = true;
          suppress.current = true;
          showGhost({ x: e.clientX, y: e.clientY, item: p.card.item });
          setOver(dayAt(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          const p = pointer.current;
          if (!p || p.id !== e.pointerId) return;
          const target = dayAt(e.clientX, e.clientY);
          clear();
          if (p.moving && target && can && !moving) {
            if (
              (p.card.scheduled || p.card.item.placed) &&
              target === p.card.item.date.slice(0, 10)
            )
              return;
            move({ id: p.card.item.id, day: target });
            void drop(p.card, target).finally(() => move(undefined));
          }
        }}
        onLostPointerCapture={clear}
        onPointerCancel={clear}
        onClick={(e) => {
          if (!suppress.current || e.detail === 0) open(card);
          suppress.current = false;
        }}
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
              : i.placed
                ? "Review · " + i.date.slice(11)
                : "Plan · " +
                  i.date.slice(8, 10) +
                  "/" +
                  i.date.slice(5, 7) +
                  " " +
                  i.date.slice(11)}
          </time>
        </span>
      </motion.button>
    );
  }
  return (
    <div className="planWrap">
      {ghost &&
        createPortal(
          <motion.div
            aria-hidden="true"
            className="planGhost"
            initial={{
              opacity: 0,
              scale: 0.86,
              x: ghost.x - 70,
              y: ghost.y - 46,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              rotate: reduced ? 0 : -3,
              x: Math.max(5, Math.min(ghost.x - 70, window.innerWidth - 190)),
              y: Math.max(5, ghost.y - 46),
            }}
            transition={
              reduced
                ? { duration: 0 }
                : { type: "spring", stiffness: 850, damping: 44, mass: 0.45 }
            }
          >
            {ghost.item.file && ghost.item.kind === "Image" && (
              <img
                alt=""
                src={"/api/media/" + ghost.item.file + "?size=thumb"}
              />
            )}
            <span>
              <b>{ghost.item.title}</b>
              <small>
                {over || "Choose a date"} · {ghost.item.date.slice(11)}
              </small>
            </span>
          </motion.div>,
          document.body,
        )}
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
              {booked.length} scheduled ·{" "}
              {calendar.filter((c) => !c.scheduled).length} awaiting approval ·{" "}
              {monthCount(data.posts, period)} / {cap} approved · MYT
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
          <p>
            Drag to change the date. Posts in review still need approval. Click
            a card to review or change the time.
          </p>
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

                return (
                  <div
                    key={d}
                    className="planDay"
                    data-day={d}
                    data-out={!d.startsWith(period)}
                    data-today={d === today}
                    data-over={over === d}
                  >
                    <time dateTime={d}>{Number(d.slice(-2))}</time>
                    {calendar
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
