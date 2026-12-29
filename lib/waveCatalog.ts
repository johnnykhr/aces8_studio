import { referenceField } from "./catalog";
import { Notice } from "./desk";
import {
  type Model,
  type Writer,
  type Schema,
  type Values,
  validateSettings,
  writerSchema,
} from "./catalog";
import { writers } from "./creative";
type Entry = Model & { path: string; schema: Schema };
const root = "https://api.wavespeed.ai/api/v3/";
async function request(url: string, body?: object) {
  if (!process.env.WAVESPEED_API_KEY)
    throw new Notice("Connect WaveSpeed first.");
  const response = await fetch(url, {
    headers: {
      Authorization: "Bearer " + process.env.WAVESPEED_API_KEY,
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw new Notice(
      "WaveSpeed could not process this request. Check the settings and try again.",
    );
  const payload = await response.json();
  if (payload.code && payload.code !== 200)
    throw new Notice("WaveSpeed request failed.");
  return payload.data;
}
function cached<T>(fetcher: () => Promise<T>) {
  let until = 0,
    pending: Promise<T> | undefined;
  return () => {
    if (!pending || Date.now() > until) {
      until = Date.now() + 300000;
      pending = fetcher().catch((e) => {
        pending = undefined;
        throw e;
      });
    }
    return pending;
  };
}
const media = cached(async (): Promise<Entry[]> => {
  const list = await request(root + "models");
  if (!Array.isArray(list) || !list.length)
    throw new Notice("Media catalogue unavailable.");
  return list.flatMap((x: any) => {
    const id = x.model_id ?? x.id;
    if (typeof id !== "string") return [];
    const endpoint = x.api_schema?.api_schemas?.find(
      (e: any) => e.type === "model_run" && e.method?.toUpperCase() === "POST",
    );
    const path = String(endpoint?.api_path ?? "").replace(/^\/api\/v3\//, "");
    const type = String(x.type ?? "unknown")
      .toLowerCase()
      .replaceAll("_", "-");
    const kind =
      /video$|^video-(?!to-)|^(digital-human|motion-control|lip-?sync|talking-head)$/.test(
        type,
      )
        ? "Video"
        : /image$|^image-(?!to-)/.test(type)
          ? "Image"
          : "Other";
    const schema = endpoint?.request_schema;
    const valid =
      path === id &&
      /^[a-zA-Z0-9][a-zA-Z0-9._-]*(\/[a-zA-Z0-9][a-zA-Z0-9._-]*)+$/.test(
        path,
      ) &&
      schema?.properties;
    return [
      {
        id,
        label: x.name || id,
        type,
        kind,
        path: valid ? path : "",
        schema: schema?.properties ? schema : { properties: {} },
      },
    ];
  });
});
const llms = cached(async (): Promise<Writer[]> => {
  const list = await request("https://llm.wavespeed.ai/v1/models");
  if (!Array.isArray(list) || !list.length)
    throw new Notice("LLM catalogue unavailable.");
  return list
    .filter((m) => typeof m.id === "string")
    .map((m) => ({
      id: m.id,
      label: m.name || m.id,
      params: Array.isArray(m.supported_parameters)
        ? m.supported_parameters
        : [],
    }));
});
export async function catalog() {
  const [models, language] = await Promise.all([
    media(),
    llms().catch(() => null),
  ]);
  return {
    models: models.map(({ id, label, kind, type, schema }) => ({
      reference: !!referenceField(schema),
      referenceLimit: referenceField(schema)?.plural
        ? (referenceField(schema)?.max ?? 12)
        : 1,
      id,
      label,
      kind,
      type,
    })),
    writers: language ?? [],
    warning: language
      ? ""
      : "LLM catalogue unavailable. You can still use your original prompt.",
  };
}
async function lookup(id: string) {
  const entry = (await media()).find((m) => m.id === id);
  if (!entry) throw new Notice("Model unavailable. Reload the catalogue.");
  return entry;
}
export async function settingsFor(id: string) {
  const entry = await lookup(id);
  return {
    schema: entry.schema,
    enabled: !!entry.path && entry.kind !== "Other",
  };
}
export async function previewConfig(
  kind: string,
  prompt: string,
  id: string,
  writerId: string,
  values: Values = {},
  options: Values = {},
) {
  const entry = await lookup(id);
  if (!entry.path || entry.kind !== kind)
    throw new Notice("Choose an available " + kind + " model.");
  const input = { ...values };
  if (Object.hasOwn(entry.schema.properties, "prompt")) input.prompt = prompt;
  const error = validateSettings(entry.schema, input);
  if (error) throw new Notice(error);
  if (input.enable_sync_mode || input.enable_base64_output)
    throw new Notice(
      "Turn off synchronous and base64 output for Studio previews.",
    );
  const writer =
    writerId === "none" ? null : (await llms()).find((m) => m.id === writerId);
  if (writer === undefined) throw new Notice("Unknown LLM.");
  const invalid = validateSettings(
    writer ? writerSchema(writer) : { properties: {} },
    options,
  );
  if (invalid) throw new Notice(invalid);
  const data = await request(root + "model/price", { model_id: id, input });
  const amount = data?.discounted_price ?? data?.price;
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    (data.currency && data.currency !== "USD")
  )
    throw new Notice("Price unavailable.");
  const allowance = writer
    ? (writers.find((w) => w.id === writer.id)?.cost ?? 20) *
      Math.max(
        1,
        Math.ceil(
          (options.max_tokens ?? options.max_completion_tokens ?? 1600) / 1600,
        ),
      )
    : 0;
  return {
    path: entry.path,
    input,
    cost: Math.ceil(amount * 1000) + allowance,
    allowance,
    options,
  };
}
