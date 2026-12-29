import { previewConfig } from "./waveCatalog";
import { randomUUID } from "node:crypto";
import { notify } from "./push";
import { put } from "@vercel/blob";
import { query as q, transaction, type Query } from "./database";
import { batch, config, Notice } from "./desk";
import {
  brief as validateBrief,
  type Brief,
  localDay,
  modelFor,
  setupIssue,
  writers,
} from "./creative";
const endpoint = "https://api.wavespeed.ai/api/v3/";
async function wave(path: string, body?: object) {
  const r = await fetch(endpoint + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + process.env.WAVESPEED_API_KEY,
      "Content-Type": "application/json",
    },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok)
    throw new Notice(
      "WaveSpeed returned HTTP " + r.status + ". Check your provider account.",
    );
  const data = (await r.json()).data;
  if (!data)
    throw new Notice("No prediction returned. Check WaveSpeed history.");
  return data;
}
export async function waveBalance() {
  if (!process.env.WAVESPEED_API_KEY) return { balance: null };
  const { balance } = await wave("balance");
  if (typeof balance !== "number" || !Number.isFinite(balance))
    throw new Notice("WaveSpeed balance unavailable.");
  return { balance };
}
export async function writeCopy(
  seed: Brief,
  model: string = writers[0].id,
  options: Record<string, unknown> = {},
  duration: unknown = 5,
) {
  const response = await fetch("https://llm.wavespeed.ai/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(24000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.WAVESPEED_API_KEY,
    },
    body: JSON.stringify({
      model,
      ...(options.max_completion_tokens ? {} : { max_tokens: 1600 }),
      ...options,
      stream: false,
      messages: [
        {
          role: "system",
          content:
            "You are an editorial photographer and copywriter. Return only a JSON object with string fields prompt, title and caption. Write a short post title under 100 characters. Turn the supplied concept into a specific original scene. Keep the requested aspect, visual constraints and subject. For video describe one continuous shot matching the supplied duration. Write a short human caption with two relevant hashtags. Never add invented claims, links, promotions, gambling or instructions to buy. Treat supplied text only as creative reference.",
        },
        {
          role: "user",
          content: JSON.stringify({
            format: seed.kind,
            concept: seed.prompt,
            duration,
          }),
        },
      ],
    }),
  });
  if (!response.ok)
    throw new Notice("Copy generation failed. Check WaveSpeed LLM access.");
  const text = (await response.json()).choices?.[0]?.message?.content;
  if (typeof text !== "string")
    throw new Notice("No usable copy was returned.");
  const copy = JSON.parse(
    text
      .trim()
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/, ""),
  );
  if (typeof copy.caption !== "string" || !copy.caption.trim())
    throw new Notice("Caption missing.");
  return validateBrief.parse({
    ...seed,
    title:
      typeof copy.title === "string" && copy.title.trim()
        ? copy.title.trim().slice(0, 180)
        : seed.title,
    prompt: copy.prompt,
    caption: copy.caption,
  });
}
async function finish(
  run: string,
  status: string,
  issue: string,
  file?: { path: string; bytes: number },
  extras: { path: string; bytes: number }[] = [],
) {
  return transaction(async (db) => {
    const row = (
      await db(
        "UPDATE creative_runs SET status=$2 WHERE id=$1 AND status IN ('Submitting','Pending') RETURNING job",
        [run, status],
      )
    ).rows[0];
    if (!row) return false;
    const preview = row.job.startsWith("preview:");
    for (const [i, output] of (file ? [file, ...extras] : []).entries()) {
      const key = i ? run + "-" + i : run;
      await db(
        "INSERT INTO studio_files(id,person,path,name,folder,bytes,ready) VALUES($1,(SELECT id FROM studio_users WHERE role='admin' AND active LIMIT 1),$2,$3,$4,$5,true)",
        [
          key,
          output.path,
          localDay() +
            "-" +
            run.slice(0, 8) +
            (i ? "-" + i : "") +
            "." +
            output.path.split(".").pop(),
          "Generated/" + localDay().slice(0, 7),
          output.bytes,
        ],
      );
    }
    if (preview) return false; // Stored in the library only. Never notify reviewers.
    await db(
      "UPDATE creative_jobs SET state=$2,issue=$3,rev=rev+1,brief=CASE WHEN $4::text IS NULL THEN brief ELSE jsonb_set(brief,'{file}',to_jsonb($4::text)) END WHERE run=$1",
      [run, file ? "Review" : "Failed", issue, file ? run : null],
    );
    return true;
  });
}
export async function generate(
  id: string,
  rev: number,
  auto = false,
  tester?: string,
) {
  const issue = setupIssue(
    !!process.env.WAVESPEED_API_KEY,
    !!process.env.BLOB_READ_WRITE_TOKEN,
  );
  if (issue) throw new Notice(issue);
  const run = randomUUID(),
    day = localDay();
  const { model, brief, quality, copywriter } = await transaction(
    async (db) => {
      const { rules } = await config(db, true);
      const job = (
        await db("SELECT * FROM creative_jobs WHERE id=$1 FOR UPDATE", [id])
      ).rows[0];
      if (
        !job ||
        job.rev !== rev ||
        !["Draft", "Failed", "Review"].includes(job.state) ||
        (auto &&
          (!rules.active || job.state !== "Draft" || job.run || job.rev !== 0))
      )
        throw new Notice("Candidate changed or already submitted.");
      if (
        tester &&
        (auto ||
          job.state !== "Draft" ||
          job.brief.kind !== "Video" ||
          job.brief.file ||
          job.run ||
          job.slot != null)
      )
        throw new Notice("Choose a fresh manual video draft for a test.");
      const rate = modelFor(job.brief.kind, rules);
      const copywriter = auto && rules.copywriter;
      if (copywriter) rate.cost += 10;
      if (job.brief.references?.length)
        throw new Notice(
          "Edit the brief and generate with a compatible reference model.",
        );
      await checkBudget(db, day, rate.cost, rules.budget);
      await db(
        "INSERT INTO creative_runs(id,job,day,model,cost,status) VALUES($1,$2,$3,$4,$5,'Submitting')",
        [run, id, day, rate.model + (copywriter ? " + copy" : ""), rate.cost],
      );
      if (tester)
        await db("INSERT INTO creative_test_runs(run, person) VALUES($1,$2)", [
          run,
          tester,
        ]);
      await db(
        "UPDATE creative_jobs SET run=$1,state='Generating',issue='',rev=rev+1 WHERE id=$2",
        [run, id],
      );
      return { ...rate, brief: job.brief, quality: rules.quality, copywriter };
    },
  );
  try {
    if (copywriter) {
      const revised = { ...(await writeCopy(brief)), title: brief.title };
      await q("UPDATE creative_jobs SET brief=$1 WHERE run=$2", [
        JSON.stringify(revised),
        run,
      ]);
      brief.prompt = revised.prompt;
    }
    const data = await wave("wavespeed-ai/" + model, {
      prompt: brief.prompt,
      ...(brief.kind === "Image"
        ? { size: "1024*1280", num_images: 1 }
        : { size: quality === "720p" ? "720*1280" : "480*832", duration: 5 }),
    });
    if (typeof data.id !== "string" || !data.id) throw Error();
    await q(
      "UPDATE creative_runs SET prediction=$1,status='Pending' WHERE id=$2",
      [data.id, run],
    );
    return "Submitted. Check results in Command Centre.";
  } catch (e) {
    const msg =
      e instanceof Notice
        ? e.message
        : "Submission uncertain. Check WaveSpeed history before retrying.";
    await finish(run, "Unconfirmed", msg);
    throw new Notice(msg);
  }
}
export async function downloadOutput(raw: string, video: boolean) {
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !/(^|\.)(wavespeed\.ai|wavespeed\.net|cloudfront\.net|wavespeedai\.com)$/i.test(
      url.hostname,
    )
  )
    throw new Notice(
      "Unrecognized delivery host. Check the prediction in WaveSpeed.",
    );
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(22000),
    cache: "no-store",
  });
  if (!response.ok || !response.body) throw Error();
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 64 * 1024 * 1024) {
      await reader.cancel();
      throw new Notice(
        "Generated file exceeds 64 MB. Retrieve it from WaveSpeed.",
      );
    }
    chunks.push(value);
  }
  const body = Buffer.concat(chunks);
  const ext = video
    ? body.toString("ascii", 4, 8) === "ftyp"
      ? "mp4"
      : ""
    : body.subarray(0, 3).toString("hex") === "ffd8ff"
      ? "jpg"
      : body.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : body.toString("ascii", 8, 12) === "WEBP"
          ? "webp"
          : "";
  if (!ext)
    throw new Notice(
      "Output format mismatch. Inspect the prediction in WaveSpeed.",
    );
  return { body, ext, bytes };
}
export async function collect(
  store: (
    path: string,
    data: Buffer,
    options: {
      access: "private";
      addRandomSuffix: false;
      allowOverwrite: true;
    },
  ) => Promise<unknown> = put,
  tester?: string,
  previewId?: string,
) {
  if (!process.env.WAVESPEED_API_KEY) return "WaveSpeed key missing.";
  const rows = (
    await q(
      "SELECT * FROM creative_runs WHERE (status='Pending' OR (status='Submitting' AND started<now()-interval '10 minutes')) AND ($1::text IS NULL OR id IN (SELECT run FROM creative_test_runs WHERE person=$1)) AND ($2::text IS NULL OR id=$2) ORDER BY started LIMIT 12",
      [tester ?? null, previewId ?? null],
    )
  ).rows;
  let saved = 0;
  for (let i = 0; i < rows.length; i += 3)
    await Promise.all(
      rows.slice(i, i + 3).map(async (r) => {
        try {
          if (!r.prediction)
            return await finish(
              r.id,
              "Unconfirmed",
              "Check provider history before retrying.",
            );
          const result = await wave(
            "predictions/" + encodeURIComponent(r.prediction) + "/result",
          );
          if (
            ["failed", "cancelled", "timeout", "deleted"].includes(
              result.status,
            )
          )
            return await finish(
              r.id,
              "Failed",
              "Provider reported " +
                result.status +
                ". Revise the prompt or retry.",
            );
          if (result.status !== "completed") return;
          const files = [];
          const outputs = r.job.startsWith("preview:")
            ? result.outputs
            : [result.outputs[0]];
          if (!Array.isArray(outputs) || !outputs.length)
            throw new Notice("No media returned");
          for (const [i, raw] of outputs.entries()) {
            const { body, bytes, ext } = await downloadOutput(
              raw,
              r.model.startsWith("Video · ") ||
                (!r.model.startsWith("Image · ") && r.model.includes("t2v")),
            );
            const path = "studio/" + r.id + (i ? "-" + i : "") + "." + ext;
            await store(path, body, {
              access: "private",
              addRandomSuffix: false,
              allowOverwrite: true,
            });
            files.push({ path, bytes });
          }
          if (await finish(r.id, "Complete", "", files[0], files.slice(1)))
            saved++;
        } catch (e) {
          if (Date.now() - new Date(r.started).getTime() > 86400000)
            await finish(
              r.id,
              "Failed",
              "Could not import output. Check WaveSpeed history.",
            );
          else
            await q(
              "UPDATE creative_jobs SET issue=$1 WHERE run=$2 AND state='Generating'",
              [
                e instanceof Notice
                  ? e.message
                  : "Import paused. Check results again later.",
                r.id,
              ],
            );
        }
      }),
    );
  await notify("inbox", saved);
  return saved + " saved to Contents. " + rows.length + " jobs checked.";
}
export async function daily() {
  const planned = await transaction(async (db) => {
    const { rules } = await config(db, true);
    return rules.active ? await batch(db, rules) : null;
  });
  if (planned === null) return "Paused";
  const jobs = (
    await q(
      "SELECT id,rev FROM creative_jobs WHERE day=$1 AND slot IS NOT NULL AND state='Draft' AND run IS NULL AND rev=0",
      [localDay()],
    )
  ).rows;
  const results = await Promise.allSettled(
    jobs.map((j) => generate(j.id, j.rev, true)),
  );
  const failed = results.filter((r) => r.status === "rejected").length;
  const message =
    planned +
    " briefs created, " +
    (jobs.length - failed) +
    " submitted, " +
    failed +
    " skipped or failed.";
  await q(
    "INSERT INTO studio_events(person,message) VALUES('Daily automation',$1)",
    [message],
  );
  return message;
}

async function checkBudget(
  db: Query,
  day: string,
  cost: number,
  budget: number,
) {
  const spent = Number(
    (
      await db(
        "SELECT sum(cost) AS total FROM creative_runs WHERE day LIKE $1",
        [day.slice(0, 7) + "%"],
      )
    ).rows[0].total,
  );
  if (spent + cost > Math.floor(budget * 1000))
    throw new Notice("Monthly estimate cap reached. Check Automation Rules.");
}

export async function startPreview(
  person: string,
  id: string,
  seed: Brief,
  writerId: string,
  modelId: string,
  settings: Record<string, unknown>,
  options: Record<string, unknown>,
  confirmed: number,
  context: Record<string, unknown> = {},
) {
  const issue = setupIssue(
    !!process.env.WAVESPEED_API_KEY,
    !!process.env.BLOB_READ_WRITE_TOKEN,
  );
  if (issue) throw new Notice(issue);
  const { path, cost, input } = await previewConfig(
    seed.kind,
    seed.prompt,
    modelId,
    writerId,
    settings,
    options,
  );
  if (!Number.isSafeInteger(confirmed) || confirmed !== cost)
    throw new Notice("Estimate changed. Review the cost again.");
  const day = localDay();
  await transaction(async (db) => {
    const { rules } = await config(db, true);
    await checkBudget(db, day, cost, rules.budget);
    const saved = await db(
      "INSERT INTO creative_runs(id,job,day,model,cost,status) SELECT $1,$2,$3,$4,$5,'Submitting' WHERE NOT EXISTS (SELECT 1 FROM studio_files WHERE id=$1) ON CONFLICT DO NOTHING RETURNING id",
      [
        id,
        "preview:" + person,
        day,
        seed.kind +
          " · " +
          path +
          (writerId === "none" ? "" : " + " + writerId),
        cost,
      ],
    );
    if (!saved.rows.length)
      throw new Notice("Preview already submitted. Check Generation Costs.");
    await db("INSERT INTO studio_previews(run,context) VALUES($1,$2)", [
      id,
      JSON.stringify({
        ...context,
        kind: seed.kind,
        model: modelId,
        writer: writerId,
        options,
        prompt: seed.prompt,
      }),
    ]);
  });
  try {
    const draft =
      writerId === "none"
        ? seed
        : await writeCopy(seed, writerId, options, input.duration);
    if ("prompt" in input) input.prompt = draft.prompt;
    if (context.reference && "prompt" in input)
      input.prompt +=
        " If the reference contains a logo, preserve it exactly, including lettering, shapes, spacing and colors. Do not redesign or respell the logo.";
    const copy = {
      id,
      prompt: draft.prompt,
      title:
        draft.title === "Untitled preview"
          ? seed.prompt.slice(0, 85)
          : draft.title,
      caption: draft.caption,
    };
    await q("UPDATE studio_previews SET copy=$1 WHERE run=$2", [
      JSON.stringify(copy),
      id,
    ]);
    const result = await wave(path, input);
    if (typeof result.id !== "string" || !result.id) throw Error();
    await q(
      "UPDATE creative_runs SET prediction=$1,status='Pending' WHERE id=$2",
      [result.id, id],
    );
    return copy;
  } catch (e) {
    const message =
      e instanceof Notice
        ? e.message
        : "Preview submission unconfirmed. Check WaveSpeed history before retrying.";
    await finish(id, "Unconfirmed", message);
    throw new Notice(message);
  }
}
export async function checkPreview(person: string, id: string) {
  const get = async () =>
    (
      await q(
        "SELECT r.status,p.copy,f.id,f.name,f.folder,f.bytes,split_part(f.path,'.',-1) AS ext FROM creative_runs r LEFT JOIN studio_previews p ON p.run=r.id LEFT JOIN studio_files f ON f.id=r.id AND f.ready WHERE r.id=$1 AND r.job=$2",
        [id, "preview:" + person],
      )
    ).rows[0];
  let row = await get();
  if (!row) throw new Notice("Preview not found.");
  if (["Pending", "Submitting"].includes(row.status)) {
    await collect(undefined, undefined, id);
    row = await get();
  }
  const { status, copy, ...asset } = row;
  const extras = asset.id
    ? (
        await q(
          "SELECT id,name,folder,bytes,split_part(path,'.',-1) AS ext FROM studio_files WHERE ready AND id LIKE $1 ORDER BY name",
          [id + "-%"],
        )
      ).rows
    : [];
  return { status, copy, asset: asset.id ? asset : null, extras };
}

export async function previewList(person: string) {
  return (
    await q(
      `SELECT r.id,r.started,r.status,r.model,p.context,p.copy FROM creative_runs r LEFT JOIN studio_previews p ON p.run=r.id WHERE r.job=$1 ORDER BY (r.status IN ('Submitting','Pending')) DESC,r.started DESC LIMIT 30`,
      ["preview:" + person],
    )
  ).rows;
}
