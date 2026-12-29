import type { Snapshot } from "./PreviewTasks";
import { useEffect, useState } from "react";
import { api } from "../lib/client";
import {
  type Catalog,
  type Schema,
  type Values,
  type Field,
  normalize,
  writerSchema,
} from "../lib/catalog";
import { writers } from "../lib/creative";
const none = { id: "none", label: "Use my original prompt", params: [] };
const title = (key: string) =>
  key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
function defaults(schema: Schema) {
  return Object.fromEntries(
    Object.entries(schema.properties)
      .filter(([k, v]) => k !== "prompt" && v.default != null)
      .map(([k, v]) => [
        k,
        ["enable_sync_mode", "enable_base64_output"].includes(k)
          ? false
          : v.default,
      ]),
  );
}
export function useModels(
  kind: string,
  admin: boolean,
  restore: Snapshot = {},
) {
  const [list, load] = useState<Catalog & { videoTester?: boolean }>(),
    [fail, error] = useState(""),
    [tick, retry] = useState(0),
    [writerId, pickWriter] = useState<string>(
      admin ? (restore.writer ?? writers[0].id) : "none",
    ),
    [mediaId, pickMedia] = useState(restore.model ?? ""),
    [settings, change] = useState<Values>({}),
    [options, tune] = useState<Values>(restore.options ?? {}),
    [details, show] = useState<{
      id: string;
      schema: Schema;
      enabled: boolean;
    }>();
  useEffect(() => {
    let live = true;
    error("");
    api("models", {})
      .then((x) => {
        if (live) load(x);
      })
      .catch(() => {
        if (live) error("WaveSpeed catalogue unavailable.");
      });
    return () => {
      live = false;
    };
  }, [tick]);
  const language = [none, ...(list?.writers ?? [])];
  const writer = language.find((w) => w.id === writerId) ?? none;
  const model =
    list?.models.find((m) => m.id === mediaId) ??
    list?.models.find(
      (m) =>
        m.id ===
        (kind === "Image"
          ? "wavespeed-ai/flux-dev"
          : "wavespeed-ai/wan-2.2/t2v-480p"),
    ) ??
    list?.models.find((m) => m.kind === kind);
  useEffect(() => {
    if (!model) return;
    let live = true;
    show(undefined);
    error("");
    change({});
    api("model-settings", { model: model.id })
      .then((x) => {
        if (live) {
          show({ ...x, id: model.id });
          const initial = defaults(x.schema);
          const portrait: Record<string, string> = {
            "wavespeed-ai/flux-dev": "1024*1280",
            "wavespeed-ai/flux-schnell": "1024*1280",
            "wavespeed-ai/wan-2.2/t2v-480p": "480*832",
            "wavespeed-ai/wan-2.2/t2v-720p": "720*1280",
          };
          const size = x.schema.properties.size;
          if (
            size &&
            portrait[model.id] &&
            (!size.enum || size.enum.includes(portrait[model.id]))
          )
            initial.size = portrait[model.id];
          change(
            restore.model === model.id && restore.settings
              ? restore.settings
              : initial,
          );
        }
      })
      .catch(() => {
        if (live) error("Model settings unavailable.");
      });
    return () => {
      live = false;
    };
  }, [model?.id, tick]);
  const schema = details?.id === model?.id ? details?.schema : undefined;
  return {
    list,
    model,
    writer,
    language,
    fail,
    retry: () => retry(tick + 1),
    schema,
    settings,
    options,
    change,
    tune,
    enabled: !!schema && details?.enabled && model?.kind === kind && !fail,
    pickMedia,
    pickWriter: (id: string) => {
      pickWriter(id);
      tune({});
    },
  };
}
function FieldInput({
  name,
  field,
  value,
  set,
  needed,
}: {
  name: string;
  field: Field;
  value: any;
  set: (v: any) => void;
  needed: boolean;
}) {
  const f = normalize(field),
    numeric = f.type === "number" || f.type === "integer",
    json = f.type === "object" || f.type === "array";
  const choices = f.enum ?? (f.type === "boolean" ? [true, false] : null);
  const locked = ["enable_sync_mode", "enable_base64_output"].includes(name);
  const label = name === "size" ? "Resolution (size)" : title(name);
  return (
    <label
      className={
        json || (/prompt|url|image|audio|video/.test(name) && !choices)
          ? "cpWide"
          : ""
      }
    >
      <span>
        {label}
        {needed ? " *" : ""}
      </span>
      {choices ? (
        <select
          disabled={locked}
          value={value == null ? "" : JSON.stringify(value)}
          onChange={(e) =>
            set(e.target.value ? JSON.parse(e.target.value) : undefined)
          }
        >
          <option value="">Default</option>
          {choices.map((c, i) => (
            <option key={i} value={JSON.stringify(c)}>
              {String(c)}
            </option>
          ))}
        </select>
      ) : json ? (
        <textarea
          rows={2}
          placeholder={f.type === "array" ? '["https://…"]' : "{ }"}
          value={
            typeof value === "string"
              ? value
              : value == null
                ? ""
                : JSON.stringify(value)
          }
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return set(undefined);
            try {
              set(JSON.parse(v));
            } catch {
              set(v);
            }
          }}
        />
      ) : (
        <input
          type={numeric ? "number" : "text"}
          min={f.minimum}
          max={f.maximum}
          step={f.type === "integer" ? 1 : "any"}
          value={value ?? ""}
          placeholder={
            numeric && (f.minimum != null || f.maximum != null)
              ? (f.minimum ?? "") + " … " + (f.maximum ?? "")
              : "Default"
          }
          onChange={(e) =>
            set(
              !e.target.value
                ? undefined
                : numeric
                  ? Number(e.target.value)
                  : e.target.value,
            )
          }
        />
      )}
      {json && (
        <details>
          <summary>Input format</summary>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 11 }}>
            {JSON.stringify(field, null, 2)}
          </pre>
        </details>
      )}
      {locked ? (
        <small>Off for Studio previews</small>
      ) : (
        f.description && <small>{f.description}</small>
      )}
    </label>
  );
}
function Fields({
  schema,
  values,
  set,
}: {
  schema: Schema;
  values: Values;
  set: (v: Values) => void;
}) {
  return (
    <div className="cpParams">
      {Object.entries(schema.properties)
        .filter(([key]) => key !== "prompt")
        .sort(
          ([a], [b]) =>
            Number(!schema.required?.includes(a)) -
            Number(!schema.required?.includes(b)),
        )
        .map(([key, field]) => (
          <FieldInput
            key={key}
            name={key}
            field={field}
            needed={!!schema.required?.includes(key)}
            value={values[key]}
            set={(v) => {
              const next = { ...values };
              if (v === undefined) delete next[key];
              else next[key] = v;
              set(next);
            }}
          />
        ))}
    </div>
  );
}
function Picker({
  name,
  items,
  selected,
  pick,
  disabled,
}: {
  name: string;
  items: { id: string; label: string; type?: string }[];
  selected: string;
  pick: (v: string) => void;
  disabled: boolean;
}) {
  const [query, search] = useState("");
  const filtered = items.filter((i) =>
    (i.id + " " + i.label + " " + (i.type ?? ""))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="cpPickerField">
      <label>
        {name} · {filtered.filter((i) => i.id !== "none").length}
        <input
          type="search"
          value={query}
          disabled={disabled}
          placeholder="Search by model or provider"
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
      </label>
      <select
        disabled={disabled}
        aria-label={name}
        title={selected}
        value={filtered.some((i) => i.id === selected) ? selected : ""}
        onChange={(e) => {
          pick(e.target.value);
          search("");
        }}
      >
        <option value="" disabled>
          {filtered.length ? "Choose a model" : "No matches"}
        </option>
        {filtered.map((i) => (
          <option key={i.id} value={i.id}>
            {i.id === "none" ? i.label : i.id}
            {i.type ? " · " + i.type : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
export function ModelSettings({
  state: s,
  admin,
  kind,
  locked,
}: {
  state: ReturnType<typeof useModels>;
  admin: boolean;
  kind: string;
  locked: boolean;
}) {
  const [all, expand] = useState(false);
  const items = s.list?.models.filter((m) => all || m.kind === kind) ?? [];
  const w = writerSchema(s.writer);
  return (
    <fieldset disabled={locked} className="cpSetup">
      {s.fail && (
        <small role="alert">
          {s.fail}{" "}
          <button type="button" onClick={s.retry}>
            Retry
          </button>
        </small>
      )}
      {s.list ? (
        <>
          <Picker
            name="LLM model"
            items={s.language}
            selected={s.writer.id}
            pick={s.pickWriter}
            disabled={!admin}
          />
          {s.list.warning && <small>{s.list.warning}</small>}
          {s.writer.id !== "none" && (
            <details>
              <summary>LLM settings</summary>
              <Fields schema={w} values={s.options} set={s.tune} />
              {!!s.writer.params.length && (
                <small>
                  Provider parameters · {s.writer.params.join(", ")}
                </small>
              )}
            </details>
          )}
          <div className="cpLine">
            <b>Media model</b>
            <button
              type="button"
              aria-pressed={all}
              onClick={() => {
                expand(!all);
                if (all && s.model?.kind !== kind) s.pickMedia("");
              }}
            >
              {all ? kind + " only" : "All models"}
            </button>
          </div>
          <Picker
            name={all ? "All models" : kind + " models"}
            items={items}
            selected={s.model?.id ?? ""}
            pick={s.pickMedia}
            disabled={false}
          />
          {s.schema ? (
            <>
              {!s.enabled && (
                <small>
                  {s.model?.kind === "Other"
                    ? "Studio previews support image and video output only."
                    : s.model?.kind !== kind
                      ? "Switch to " +
                        s.model?.kind +
                        " to preview this format."
                      : "No compatible preview endpoint."}
                </small>
              )}
              <div className="cpLine">
                <b>Model settings</b>
                <button
                  type="button"
                  onClick={() => s.change(defaults(s.schema!))}
                >
                  Reset defaults
                </button>
              </div>
              <Fields schema={s.schema} values={s.settings} set={s.change} />
              {Object.keys(s.schema.properties).every(
                (k) => k === "prompt",
              ) && <small>No additional parameters.</small>}
            </>
          ) : (
            !s.fail && <small>Loading settings…</small>
          )}
        </>
      ) : (
        !s.fail && <small>Loading WaveSpeed models…</small>
      )}
    </fieldset>
  );
}
