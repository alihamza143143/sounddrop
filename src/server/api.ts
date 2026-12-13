import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, count, desc, eq, gt } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { drops } from "../db/schema";
import { MAX_TITLE_LENGTH, MAX_UPLOAD_BYTES, RETENTION_DAYS, RETENTION_SECONDS } from "../lib/limits";
import { downsamplePeaks } from "../lib/peaks";
import { looksLikeWav } from "../lib/wav";
import type { AppEnv } from "./env";

type HonoEnv = { Variables: { env: AppEnv } };

const ID_RE = /^[A-Za-z0-9]{10}$/;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

async function hashIp(ip: string, salt: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`));
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

function cleanTitle(raw: string | undefined) {
  const t = (raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TITLE_LENGTH);
  return t || "Untitled drop";
}

/** Read a request body but stop as soon as it goes over `limit` bytes. */
async function readLimited(body: ReadableStream<Uint8Array> | null, limit: number): Promise<Uint8Array | "too-big"> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return "too-big";
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out;
}

function cutoff() {
  return new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

export const api = new Hono<HonoEnv>().basePath("/api");

api.use("*", async (c, next) => {
  c.set("env", getCloudflareContext().env as unknown as AppEnv);
  await next();
  if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store");
});

api.onError((err, c) => {
  console.error("api error", err);
  return c.json({ error: "Something went wrong on our side. Please try again." }, 500);
});

api.notFound((c) => c.json({ error: "Not found" }, 404));

api.get("/health", (c) => c.json({ ok: true }));

/** Upload a WAV. Body = raw audio/wav bytes; ?title= optional. */
api.post("/drops", async (c) => {
  const env = c.get("env");
  const declared = Number(c.req.header("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES) return c.json({ error: "The file is over the 2 MB upload limit." }, 413);

  const ip = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ipHash = await hashIp(ip, env.IP_SALT);
  const db = getDb(env.DATABASE_URL);
  const perHour = Number(env.UPLOADS_PER_HOUR) || 10;
  const [{ n }] = await db
    .select({ n: count() })
    .from(drops)
    .where(and(eq(drops.ipHash, ipHash), gt(drops.createdAt, new Date(Date.now() - 60 * 60 * 1000))));
  if (n >= perHour) {
    return c.json({ error: `Upload limit reached (${perHour} per hour). Please try again later.` }, 429, { "Retry-After": "600" });
  }
  const perDay = Number(env.UPLOADS_PER_DAY) || 100;
  const [{ today }] = await db
    .select({ today: count() })
    .from(drops)
    .where(gt(drops.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
  if (today >= perDay) {
    return c.json({ error: "SoundDrop has reached its upload limit for today. Please try again tomorrow." }, 503, { "Retry-After": "3600" });
  }

  const body = await readLimited(c.req.raw.body, MAX_UPLOAD_BYTES);
  if (body === "too-big") return c.json({ error: "The file is over the 2 MB upload limit." }, 413);
  if (body.byteLength === 0) return c.json({ error: "The upload was empty." }, 400);
  if (!looksLikeWav(body.subarray(0, 12))) {
    return c.json({ error: "Only WAV uploads are accepted. The page converts your file to WAV before uploading." }, 415);
  }

  const id = newId();
  const audioKey = `drops/${id}.wav`;
  const title = cleanTitle(c.req.query("title"));
  await db.insert(drops).values({ id, title, audioKey, status: "processing", sizeBytes: body.byteLength, ipHash });
  await env.AUDIO.put(audioKey, body, { expirationTtl: RETENTION_SECONDS, metadata: { size: body.byteLength } });
  await env.JOBS.send({ id });
  return c.json({ id, status: "processing" }, 201);
});

/** Latest ready drops for the home page. */
api.get("/drops", async (c) => {
  const db = getDb(c.get("env").DATABASE_URL);
  const rows = await db
    .select({ id: drops.id, title: drops.title, durationMs: drops.durationMs, peaks: drops.peaks, createdAt: drops.createdAt })
    .from(drops)
    .where(and(eq(drops.status, "ready"), gt(drops.createdAt, cutoff())))
    .orderBy(desc(drops.createdAt))
    .limit(10);
  return c.json({ drops: rows.map((r) => ({ ...r, peaks: downsamplePeaks(r.peaks ?? [], 48) })) });
});

/** Status + waveform for the share page (polled while processing). */
api.get("/drops/:id", async (c) => {
  const id = c.req.param("id");
  if (!ID_RE.test(id)) return c.json({ error: "Not found" }, 404);
  const db = getDb(c.get("env").DATABASE_URL);
  const [d] = await db.select().from(drops).where(eq(drops.id, id)).limit(1);
  if (!d || d.createdAt < cutoff()) return c.json({ error: "This drop does not exist or has expired." }, 404);
  return c.json({
    id: d.id,
    title: d.title,
    status: d.status,
    durationMs: d.durationMs,
    peaks: d.peaks,
    error: d.error,
    createdAt: d.createdAt,
  });
});

/** Serve the WAV from KV, with Range support (iOS Safari needs it for playback and seeking). */
api.get("/drops/:id/audio", async (c) => {
  const id = c.req.param("id");
  if (!ID_RE.test(id)) return c.json({ error: "Not found" }, 404);
  const audio = await c.get("env").AUDIO.get(`drops/${id}.wav`, { type: "arrayBuffer", cacheTtl: 3600 });
  if (!audio) return c.json({ error: "This audio has expired or does not exist." }, 404);
  const size = audio.byteLength;
  const baseHeaders: Record<string, string> = {
    "Content-Type": "audio/wav",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400, immutable",
    ETag: `"${id}"`,
  };

  const range = c.req.header("range");
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && m && (m[1] || m[2])) {
    let start: number;
    let end: number;
    if (m[1] === "") {
      start = Math.max(0, size - Number(m[2])); // suffix range: last N bytes
      end = size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    }
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { ...baseHeaders, "Content-Range": `bytes */${size}` } });
    }
    return new Response(audio.slice(start, end + 1), {
      status: 206,
      headers: { ...baseHeaders, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(audio, { headers: { ...baseHeaders, "Content-Length": String(size) } });
});
