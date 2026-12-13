import { and, eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { drops } from "../db/schema";
import { MAX_CLIP_MS, MAX_CLIP_SECONDS, PEAK_COUNT } from "../lib/limits";
import { computePeaks } from "../lib/peaks";
import { parseWav, WavError } from "../lib/wav";
import type { AppEnv } from "./env";

export class AudioNotVisibleYet extends Error {
  constructor(id: string) {
    super(`audio for ${id} is not visible in KV yet`);
    this.name = "AudioNotVisibleYet";
  }
}

/**
 * Queue job: read the WAV from KV, validate it, compute peaks + duration, save to Postgres.
 * Bad input marks the drop "failed" with a reason. Infrastructure errors throw so the queue retries.
 */
export async function processDrop(env: AppEnv, id: string): Promise<"ready" | "failed" | "skipped"> {
  const db = getDb(env.DATABASE_URL);
  const [drop] = await db.select().from(drops).where(eq(drops.id, id)).limit(1);
  if (!drop || drop.status !== "processing") return "skipped"; // unknown or already done (idempotent)

  // KV is eventually consistent: a value written moments ago in another location can be
  // briefly invisible here. Throw so the queue retries with backoff instead of failing the drop.
  const buffer = await env.AUDIO.get(drop.audioKey, "arrayBuffer");
  if (!buffer) throw new AudioNotVisibleYet(id);
  let info;
  try {
    info = parseWav(buffer);
  } catch (err) {
    if (err instanceof WavError) return markFailed(env, id, err.message);
    throw err;
  }
  if (info.frames === 0) return markFailed(env, id, "The clip has no audio samples.");
  if (info.durationMs > MAX_CLIP_MS) {
    return markFailed(env, id, `The clip is ${(info.durationMs / 1000).toFixed(1)} s long. The limit is ${MAX_CLIP_SECONDS} s.`);
  }

  // Copy so the Int16Array starts on an even byte offset.
  const samples = new Int16Array(buffer.slice(info.dataOffset, info.dataOffset + info.dataLength));
  const peaks = computePeaks(samples, info.channels, PEAK_COUNT);

  await db
    .update(drops)
    .set({ status: "ready", durationMs: info.durationMs, peaks, error: null, processedAt: new Date() })
    .where(and(eq(drops.id, id), eq(drops.status, "processing")));
  return "ready";
}

export async function markFailed(env: AppEnv, id: string, reason: string): Promise<"failed"> {
  const db = getDb(env.DATABASE_URL);
  await db
    .update(drops)
    .set({ status: "failed", error: reason, processedAt: new Date() })
    .where(and(eq(drops.id, id), eq(drops.status, "processing")));
  return "failed";
}
