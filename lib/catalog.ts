export type Field = {
  type?: string | string[];
  title?: string;
  description?: string;
  enum?: any[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  default?: any;
  items?: Field;
  anyOf?: Field[];
  oneOf?: Field[];
};
export type Schema = { properties: Record<string, Field>; required?: string[] };
export type Model = {
  reference?: boolean;
  referenceLimit?: number;
  id: string;
  label: string;
  type: string;
  kind: string;
};
export type Writer = { id: string; label: string; params: string[] };
export type Catalog = { models: Model[]; writers: Writer[]; warning?: string };
export type Values = Record<string, any>;
export function normalize(f: Field) {
  const choices = f.anyOf || f.oneOf || [];
  const actual = choices.find((x) => x.type !== "null") || {};
  const type = actual.type || f.type;
  return {
    ...f,
    ...actual,
    type: Array.isArray(type) ? type.find((t) => t !== "null") : type,
  };
}
export const tuning: Record<string, Field> = {
  temperature: { type: "number", minimum: 0, maximum: 2 },
  top_p: { type: "number", minimum: 0, maximum: 1 },
  max_tokens: { type: "integer", minimum: 1, maximum: 16000, default: 1600 },
  max_completion_tokens: {
    type: "integer",
    minimum: 1,
    maximum: 16000,
    default: 1600,
  },
  seed: { type: "integer" },
  frequency_penalty: { type: "number", minimum: -2, maximum: 2 },
  presence_penalty: { type: "number", minimum: -2, maximum: 2 },
  reasoning_effort: {
    type: "string",
    enum: ["none", "minimal", "low", "medium", "high", "xhigh"],
  },
  stop: { type: "array" },
  top_k: { type: "integer", minimum: 0 },
  min_p: { type: "number", minimum: 0, maximum: 1 },
};
export function writerSchema(w: Writer): Schema {
  const keys = w.params.length
    ? w.params
    : ["temperature", "top_p", "max_tokens"];
  return {
    properties: Object.fromEntries(
      keys
        .filter(
          (k) =>
            Object.hasOwn(tuning, k) &&
            !(k === "max_tokens" && keys.includes("max_completion_tokens")),
        )
        .map((k) => [k, tuning[k]]),
    ),
  };
}
export function validateSettings(schema: Schema, values: Values) {
  if (!values || typeof values !== "object" || Array.isArray(values))
    return "Invalid settings";
  for (const k of schema.required ?? [])
    if (
      values[k] == null ||
      values[k] === "" ||
      (Array.isArray(values[k]) && !values[k].length)
    )
      return "Enter " + k.replaceAll("_", " ");
  for (const [key, v] of Object.entries(values)) {
    if (
      !Object.hasOwn(schema.properties, key) ||
      ["__proto__", "constructor", "prototype"].includes(key)
    )
      return "Unsupported setting: " + key;
    const f = normalize(schema.properties[key]);
    if (f.enum && !f.enum.includes(v)) return "Choose a valid " + key;
    if (f.type === "integer" || f.type === "number") {
      if (
        !Number.isFinite(v) ||
        (f.type === "integer" && !Number.isInteger(v)) ||
        v < (f.minimum ?? -Infinity) ||
        v > (f.maximum ?? Infinity)
      )
        return "Check " + key + " range";
    } else if (f.type === "array") {
      if (
        !Array.isArray(v) ||
        v.length < (f.minItems ?? 0) ||
        v.length > (f.maxItems ?? Infinity)
      )
        return "Check " + key;
    } else if (f.type === "object") {
      if (!v || typeof v !== "object" || Array.isArray(v))
        return "Check " + key;
    } else if (f.type === "string") {
      if (
        typeof v !== "string" ||
        v.length < (f.minLength ?? 0) ||
        v.length > (f.maxLength ?? Infinity)
      )
        return "Check " + key;
    } else if (f.type === "boolean" && typeof v !== "boolean")
      return "Check " + key;
  }
  return "";
}

export function referenceField(schema?: Schema) {
  if (!schema) return;
  for (const key of [
    "reference_images",
    "reference_image",
    "reference_image_urls",
    "reference_image_url",
    "images",
    "image",
    "image_urls",
    "image_url",
    "input_images",
    "input_image",
    "first_frame",
    "start_image",
  ]) {
    const f = schema.properties[key];
    if (!f) continue;
    const field = normalize(f);
    if (
      field.type === "string" ||
      (field.type === "array" &&
        (!field.items || field.items.type === "string"))
    )
      return { key, plural: field.type === "array", max: field.maxItems };
  }
}
