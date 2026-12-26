import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cap, localDay, monthCount, type Candidate } from "../lib/creative";
import type { Post } from "../lib/model";

export function Schedule({
  item,
  posts,
  back,
  confirm,
  busy,
  error,
}: {
  item: Candidate;
  posts: Post[];
  back: () => void;
  confirm: (date: string) => void;
  busy: boolean;
  error: string;
}) {
  const today = localDay();
  const [day, pick] = useState(
    item.date.slice(0, 10) < today ? today : item.date.slice(0, 10),
  );
  const [time, setTime] = useState(item.date.slice(11));
  const period = day.slice(0, 7);
  const first = new Date(period + "-01T00:00:00Z");
  const start = (first.getUTCDay() + 6) % 7;
  const monthStart = (offset: number) =>
    new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1));
  const length = new Date(+monthStart(1) - 86400000).getUTCDate();
  const label = first.toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const count = monthCount(posts, period);
  const scheduled = posts
    .filter((p) => p.status === "Scheduled" && p.date.startsWith(period))
    .sort((a, b) => a.date.localeCompare(b.date));
  const bookings = scheduled.filter((p) => p.date.startsWith(day));
  const date = day + "T" + time;
  const issue =
    count >= cap
      ? "Monthly limit reached. Choose another month."
      : !time
        ? "Choose a time."
        : Date.parse(date + "+08:00") <= Date.now()
          ? "Choose a future time."
          : posts.some(
                (p) =>
                  p.date === date &&
                  p.channels.some((c) => item.channels.includes(c)),
              )
            ? "This time is booked on a selected channel. Choose another time."
            : "";
  function move(offset: number) {
    const next = monthStart(offset).toISOString().slice(0, 10);
    pick(next < today ? today : next);
  }
  return (
    <form
      className="acSchedule"
      onSubmit={(e) => {
        e.preventDefault();
        if (!issue && !busy) confirm(date);
      }}
    >
      <fieldset disabled={busy}>
        <strong>{item.title}</strong>
        <p>{item.channels.join(" · ")} · Malaysia time (MYT)</p>
        <div className="acLine">
          <button
            type="button"
            aria-label="Previous month"
            disabled={period <= today.slice(0, 7)}
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <b aria-live="polite">{label}</b>
          <button type="button" aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
        <div className="acDays">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <span key={d}>{d}</span>
          ))}
          {Array.from({ length }, (_, k) => {
            const d = period + "-" + String(k + 1).padStart(2, "0");
            const n = scheduled.filter((p) => p.date.startsWith(d)).length;
            return (
              <button
                key={d}
                type="button"
                style={k === 0 ? { gridColumnStart: start + 1 } : undefined}
                disabled={d < today}
                aria-label={d + ", " + n + " scheduled"}
                aria-pressed={d === day}
                onClick={() => pick(d)}
              >
                {k + 1}
                {n > 0 && <small>{n}</small>}
              </button>
            );
          })}
        </div>
        <div className="acCalendarKey">
          <span>Scheduled posts</span>
          <span>
            {count} / {cap} approved this month
          </span>
        </div>
        <div className="acSlot">
          <div>
            <b>
              {new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              })}
            </b>
            {bookings.length ? (
              bookings.map((p) => (
                <p key={p.id}>
                  {p.date.slice(11)} · {p.title} · {p.channels.join(" / ")}
                </p>
              ))
            ) : (
              <p>No scheduled posts</p>
            )}
          </div>
          <label>
            Post time · MYT
            <input
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
        </div>
        {(issue || error) && <p role="alert">{issue || error}</p>}
        <p>
          Confirming adds the post to the Studio calendar. Publish separately on
          the selected channels.
        </p>
        <div className="acActions">
          <button type="button" onClick={back}>
            Back
          </button>
          <button className="primary" type="submit" disabled={!!issue || busy}>
            {busy ? "Scheduling…" : "Confirm schedule"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
