import { useRef, useEffect } from "react";
import type { Candidate } from "../lib/creative";
import { X } from "lucide-react";
export type Batch = {
  operation: "approve" | "reject" | "delete";
  items: Candidate[];
};
export function BatchDecision({
  batch,
  busy,
  error,
  cancel,
  submit,
}: {
  batch: Batch;
  busy: boolean;
  error: string;
  cancel: () => void;
  submit: (extra: object) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { operation, items } = batch;
  const approve = operation === "approve";
  const label = {
    approve: "Approve and schedule",
    reject: "Reject",
    delete: "Delete",
  }[operation];
  return (
    <dialog
      className="acDecision batchDialog"
      ref={ref}
      aria-labelledby="bulkTitle"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) cancel();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          const fields = new FormData(e.currentTarget);
          submit({
            operation,
            checked: fields.has("checked"),
            note: fields.get("note") || "",
            rows: items.map(({ id, rev }, i) => ({
              id,
              rev,
              date: approve ? fields.get("date" + i) : undefined,
            })),
          });
        }}
      >
        <div className="acLine">
          <h2 id="bulkTitle">
            {label} · {items.length}
          </h2>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={cancel}
          >
            <X />
          </button>
        </div>
        <p>
          {approve
            ? "Review each post and confirm the schedule in Malaysia time. Publishing remains manual."
            : operation === "delete"
              ? "Remove these rows from Contents? Media files and generation costs will be kept."
              : "Move these items to Rejected? You can restore them later."}
        </p>
        <fieldset disabled={busy}>
          <div className="batchList">
            {items.map((i, index) => (
              <div key={i.id}>
                {i.file &&
                  (i.kind === "Video" ? (
                    <video
                      controls
                      playsInline
                      preload="metadata"
                      src={"/api/media/" + i.file}
                    />
                  ) : (
                    <img
                      loading="lazy"
                      alt=""
                      src={"/api/media/" + i.file + "?size=thumb"}
                    />
                  ))}
                <div>
                  <strong>
                    {index + 1}. {i.title}
                  </strong>
                  <small>{i.channels.join(" · ")}</small>
                  {approve && (
                    <>
                      <p>{i.caption}</p>
                      <input
                        aria-label={"Schedule " + i.title}
                        name={"date" + index}
                        required
                        type="datetime-local"
                        defaultValue={i.date}
                      />
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
          {approve && (
            <label className="acClearance">
              <input type="checkbox" name="checked" required />
              I’ve reviewed every caption, media rights and platform
              eligibility.
            </label>
          )}
          {operation === "reject" && (
            <textarea
              name="note"
              maxLength={500}
              placeholder="Reason for rejection (optional)"
              aria-label="Reason for rejection"
            />
          )}
          {error && <p role="alert">{error}</p>}
          <div className="acActions">
            <button type="button" onClick={cancel}>
              Cancel
            </button>
            <button type="submit" className={approve ? "primary" : "acDanger"}>
              {busy ? "Saving…" : label}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
