import { z } from "zod";
export const channels = ["Instagram", "Facebook", "YouTube"] as const;
export const stages = [
  "Draft",
  "In review",
  "Approved",
  "Scheduled",
  "Published",
] as const;
export const metrics = [
  "views",
  "shares",
  "watch seconds",
  "retention %",
  "completion %",
  "new followers",
] as const;
const text = z.string().max(10000),
  link = z.union([z.literal(""), z.url({ protocol: /^https$/ })]);
export const title = z.string().trim().min(1).max(180);
export const post = z
  .object({
    id: z.number().int().nonnegative(),
    title,
    channels: z.array(z.enum(channels)).min(1).max(3),
    date: z.string().regex(/^$|^\d{4}-\d\d-\d\dT\d\d:\d\d$/),
    status: z.enum(stages),
    placed: z.boolean().optional(),
    references: z.array(z.string().min(1).max(50)).max(12).optional(),
    prompt: z.string().max(2500).optional(),
    note: z.string().max(500).optional(),
    campaign: text.default(""),
    caption: text.default(""),
    art: z.coerce
      .string()
      .regex(/^[0-3]?$/)
      .default(""),
    drive: link.default(""),
    url: link.default(""),
    file: z.string().max(50).default(""),
    Instagram: text.optional(),
    Facebook: text.optional(),
    YouTube: text.optional(),
    yt: text.optional(),
    history: z
      .array(z.record(z.string(), z.union([text, z.number()])))
      .default([]),
  })
  .refine(
    (p) => !!p.date || !["Published", "Scheduled"].includes(p.status),
    "Set a date for scheduled or published posts",
  );
export const records = z.object({
  posts: z.array(post),
  tasks: z.array(
    z.object({ title, done: z.boolean().optional(), owner: text.optional() }),
  ),
});
export type Post = z.infer<typeof post>;
export type User = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "viewer";
  active: boolean;
};
export type Asset = {
  ext?: string;
  id: string;
  name: string;
  folder: string;
  bytes: number;
};
export type Data = z.infer<typeof records> & {
  version: number;
  user: User;
  team: User[];
  folders?: string[];
  files: Asset[];
  log: string[];
  activityIds?: string[];
  storage: boolean;
  pending?: number;
};
