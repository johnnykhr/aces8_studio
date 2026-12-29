import { z } from "zod";
import { channels, title, type Post } from "./model";
export const sections = [
  "Command Centre",
  "Content Planner",
  "Creative Studio",
  "Approval Inbox",
  "Content Reserve",
  "Automation Rules",
  "Brand Kit",
  "AI Performance",
  "Generation Costs",
  "Integrations",
  "Social Accounts",
];
export const cap = 30;
export const counted = (p: Post) =>
  ["Approved", "Scheduled", "Published"].includes(p.status);
export function monthCount(posts: Post[], month: string) {
  return posts.filter((p) => counted(p) && p.date.startsWith(month)).length;
}
export const localDay = (offset = 0) =>
  new Date(Date.now() + 28800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
export const settings = z.object({
  images: z.number().int().min(3).max(6),
  videos: z.number().int().min(2).max(4),
  buffer: z.number().int().min(1).max(28),
  active: z.boolean(),
  copywriter: z.boolean().default(false),
  budget: z.number().min(0).max(10000),
  style: z.string().trim().min(1).max(900),
  avoid: z.string().max(500),
  topics: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .refine(
      (s) =>
        s.split("\n").some((t) => t.trim()) &&
        s.split("\n").every((t) => t.length <= 90),
    ),
  quality: z.enum(["480p", "720p"]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  accounts: z.object({
    Instagram: z.string().max(100),
    Facebook: z.string().max(100),
    YouTube: z.string().max(100),
  }),
});
export type Rules = z.infer<typeof settings>;
export const defaults: Rules = {
  images: 3,
  videos: 2,
  buffer: 3,
  active: false,
  copywriter: false,
  budget: 0,
  quality: "720p",
  time: "18:00",
  style:
    "Cinematic editorial photography, midnight navy shadows, warm orange highlights, natural textures, clean framing.",
  avoid: "No lettering, logos, watermarks, betting, promotions or minors.",
  topics:
    "City after rain\nTrackside details\nThe coast at dawn\nNight photography\nAutomotive design\nArchitecture in motion\nStreet photography",
  accounts: { Instagram: "", Facebook: "", YouTube: "" },
};
export const brief = z.object({
  title,
  kind: z.enum(["Image", "Video"]),
  prompt: z.string().trim().min(3).max(2500),
  caption: z.string().max(4000),
  date: z.iso
    .datetime({ local: true, precision: -1 })
    .refine((d) => d.length === 16),
  channels: z.array(z.enum(channels)).min(1).max(3),
  file: z.string().max(50),
  note: z.string().max(500),
});
export type Brief = z.infer<typeof brief>;
export type Candidate = Brief & {
  slot?: number | null;
  id: string;
  day: string;
  rev: number;
  state:
    | "Draft"
    | "Generating"
    | "Review"
    | "Reserve"
    | "Rejected"
    | "Approved"
    | "Failed";
  issue: string;
  postid: number | null;
};
export type Run = {
  model: string;
  cost: number;
  status: string;
  day: string;
  job: string;
};
export type Desk = {
  videoTester?: boolean;
  items: Candidate[];
  rules: Rules;
  version: number;
  runs: Run[];
  key: boolean;
  cron: boolean;
};
export function modelFor(kind: string, r: Rules) {
  return kind === "Image"
    ? { model: "flux-dev", cost: 12 }
    : {
        model: "wan-2.2/t2v-" + r.quality,
        cost: r.quality === "720p" ? 300 : 150,
      };
}
export const usd = (n: number) => "$" + (n / 1000).toFixed(3);
export function mediaKind(name: string) {
  return /\.(mp4|webm|mov)$/i.test(name)
    ? "Video"
    : /\.(jpg|jpeg|png|webp)$/i.test(name)
      ? "Image"
      : "";
}
export function plan(day: string, r: Rules): Brief[] {
  const topics = r.topics
    .split("\n")
    .map((t) => t.trim())
    .filter(Boolean);
  const angles = [
    "Street level",
    "From above",
    "Close up",
    "After hours",
    "First light",
    "In reflection",
    "At the edge",
    "In silhouette",
    "Through glass",
    "In detail",
  ];
  const lighting = [
    "blue hour",
    "soft daylight",
    "late afternoon sun",
    "neon reflections",
    "misty dawn",
    "rain-diffused light",
  ];
  const hooks = [
    "Which detail caught your eye first?",
    "A different view of a familiar place.",
    "Take a second look at the light.",
    "Some moments are worth slowing down for.",
    "What would you frame differently?",
    "A study in colour and contrast.",
    "Save this perspective for your next shoot.",
  ];
  const n = Math.floor(Date.parse(day) / 86400000);
  const date = new Date(Date.parse(day) + r.buffer * 86400000)
    .toISOString()
    .slice(0, 10);
  return Array.from({ length: r.images + r.videos }, (_, i) => {
    const video = i >= r.images,
      topic = topics[(n + i) % topics.length],
      angle = angles[(n * 3 + i) % angles.length];
    return {
      title: topic + " · " + angle,
      kind: video ? "Video" : "Image",
      date: date + "T" + r.time,
      channels: video ? [...channels] : ["Instagram", "Facebook"],
      file: "",
      note: "",
      prompt: [
        topic,
        angle,
        lighting[(n + i * 5) % lighting.length],
        video
          ? i % 2
            ? "Slow tracking shot, subtle parallax, single uninterrupted vertical take"
            : "Smooth gradual push-in, realistic motion, vertical composition"
          : "Portrait editorial still, strong focal point",
        r.style,
        r.avoid,
      ].join(". "),
      caption:
        topic +
        " — " +
        angle.toLowerCase() +
        ". " +
        hooks[(n * 2 + i) % hooks.length] +
        "\n\n#" +
        topic.replace(/[^\p{L}\p{N}]/gu, "") +
        " #" +
        (video ? "ShortFilm" : "Photography"),
    };
  });
}

export function setupIssue(
  key: boolean,
  storage: boolean,
  daily?: { cron: boolean; budget: number },
) {
  const missing = [];
  if (!key) missing.push("WaveSpeed API key (WAVESPEED_API_KEY)");
  if (!storage)
    missing.push("Private Vercel Blob token (BLOB_READ_WRITE_TOKEN)");
  if (daily && !daily.cron)
    missing.push("Daily scheduler secret (CRON_SECRET)");
  return [
    missing.length
      ? "Missing: " +
        missing.join(", ") +
        ". Add to Vercel Production and redeploy."
      : "",
    daily && !daily.budget ? "Set a monthly estimate cap above USD 0." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export const writers = [
  { id: "deepseek/deepseek-v4-flash", label: "DeepSeek V4 Flash", cost: 10 },
  { id: "deepseek/deepseek-v4-pro-0813", label: "DeepSeek V4 Pro", cost: 20 },
  { id: "none", label: "Use my prompt without rewriting", cost: 0 },
] as const;
export const renderers = [
  { kind: "Image", id: "flux-dev", label: "FLUX Dev · 4:5", cost: 12 },
  { kind: "Image", id: "flux-schnell", label: "FLUX Schnell · 4:5", cost: 3 },
  {
    kind: "Video",
    id: "wan-2.2/t2v-480p",
    label: "Wan 2.2 · 480p · 5s",
    cost: 150,
  },
  {
    kind: "Video",
    id: "wan-2.2/t2v-720p",
    label: "Wan 2.2 · 720p · 5s",
    cost: 300,
  },
] as const;
