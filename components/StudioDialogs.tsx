"use client";
import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import {
  CircleAlert,
  Copy,
  FileUp,
  Sparkles,
  Trash2,
  UserMinus,
  X,
} from "lucide-react";

const symbols = {
  billing: Sparkles,
  remove: Trash2,
  disable: UserMinus,
  import: FileUp,
  copy: Copy,
  notice: CircleAlert,
};
type Request = {
  kind: keyof typeof symbols;
  title: string;
  message: string;
  details?: [string, string][];
  text?: string;
  action: string;
  accept?: () => void;
};
const Context = createContext<((request: Request) => void) | null>(null);
export function useDialog() {
  const show = useContext(Context);
  if (!show) throw new Error("Missing StudioDialogs");
  return show;
}
export function StudioDialogs({ children }: { children: ReactNode }) {
  const [request, show] = useState<Request | null>(null);
  return (
    <Context.Provider value={show}>
      {children}
      {request && <Panel request={request} dismiss={() => show(null)} />}
    </Context.Provider>
  );
}

function Panel({
  request: r,
  dismiss,
}: {
  request: Request;
  dismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const Icon = symbols[r.kind];
  const destructive = r.kind === "disable" || r.kind === "remove";
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const field = dialog.querySelector("textarea");
    if (field) {
      field.focus();
      field.select();
    } else
      dialog.querySelector<HTMLButtonElement>(".sdActions button")?.focus();
    return () => dialog.close();
  }, []);
  function close(accept = false) {
    if (!ref.current?.open) return;
    ref.current.close();
    dismiss();
    if (accept) r.accept?.();
  }
  return (
    <dialog
      ref={ref}
      className="sdPanel"
      data-danger={destructive}
      aria-labelledby="sdTitle"
      aria-describedby="sdMessage"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="sdTop">
        <span>
          <Icon aria-hidden="true" />
        </span>
        <button type="button" aria-label="Close dialog" onClick={() => close()}>
          <X />
        </button>
      </div>
      <h2 id="sdTitle">{r.title}</h2>
      <p id="sdMessage">{r.message}</p>
      {r.details && (
        <dl>
          {r.details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.text !== undefined && (
        <textarea readOnly rows={6} aria-label="Caption" value={r.text} />
      )}
      <div className="sdActions">
        {r.accept && (
          <button type="button" onClick={() => close()}>
            Cancel
          </button>
        )}
        <button type="button" className="primary" onClick={() => close(true)}>
          {r.action}
        </button>
      </div>
    </dialog>
  );
}
