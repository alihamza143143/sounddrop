/** Browser-only: decode any audio file, keep the first 30 s, mono, 22.05 kHz, 16-bit WAV. */
import { downmix, resampleLinear } from "./dsp";
import { MAX_CLIP_SECONDS, MAX_INPUT_BYTES, TARGET_SAMPLE_RATE } from "./limits";
import { encodeWav } from "./wav";

/** An error whose message is safe and useful to show to the user. */
export class UserError extends Error {}

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
  webkitOfflineAudioContext?: typeof OfflineAudioContext;
};

let shared: AudioContext | null = null;

/** One AudioContext for decoding (iOS limits how many can exist). */
function audioContext(): AudioContext {
  if (!shared || shared.state === "closed") {
    const w = window as WebkitWindow;
    const Ctor = window.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) throw new UserError("This browser can't process audio. Try a recent Chrome, Safari or Firefox.");
    shared = new Ctor();
  }
  return shared;
}

export function offlineContext(channels: number, frames: number, sampleRate: number): OfflineAudioContext {
  const w = window as WebkitWindow;
  const Ctor = window.OfflineAudioContext ?? w.webkitOfflineAudioContext;
  if (!Ctor) throw new Error("OfflineAudioContext is not available");
  return new Ctor(channels, frames, sampleRate);
}

/** startRendering() returns a promise in modern browsers and fires oncomplete in old Safari. */
export function renderOffline(ctx: OfflineAudioContext): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    ctx.oncomplete = (e) => resolve(e.renderedBuffer);
    const p = ctx.startRendering() as Promise<AudioBuffer> | undefined;
    if (p && typeof p.then === "function") p.then(resolve, reject);
  });
}

export function decodeAudio(data: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = audioContext();
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (b: AudioBuffer) => {
      if (!settled) {
        settled = true;
        resolve(b);
      }
    };
    const fail = () => {
      if (!settled) {
        settled = true;
        reject(new UserError("This file couldn't be read as audio. Try an MP3, WAV, M4A or OGG file."));
      }
    };
    try {
      // Callback form for older Safari; promise form everywhere else.
      const p = ctx.decodeAudioData(data, ok, fail) as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === "function") p.then(ok, fail);
    } catch {
      fail();
    }
  });
}

async function renderMono(buffer: AudioBuffer, seconds: number): Promise<Float32Array> {
  const frames = Math.round(seconds * TARGET_SAMPLE_RATE);
  const ctx = offlineContext(1, frames, TARGET_SAMPLE_RATE); // 1-channel destination downmixes stereo
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start(0);
  const rendered = await renderOffline(ctx);
  return rendered.getChannelData(0);
}

export interface Clip {
  wav: ArrayBuffer;
  seconds: number;
  trimmed: boolean;
}

/** Trim to 30 s, downmix to mono, resample to 22.05 kHz, encode as 16-bit WAV. */
export async function toClip(buffer: AudioBuffer): Promise<Clip> {
  const seconds = Math.min(buffer.duration, MAX_CLIP_SECONDS);
  if (seconds < 0.1) throw new UserError("That clip is too short to share. Pick something longer than a tenth of a second.");
  let mono: Float32Array;
  try {
    mono = await renderMono(buffer, seconds);
  } catch {
    // Fallback if this browser can't render offline at 22.05 kHz.
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    mono = resampleLinear(downmix(channels, Math.floor(seconds * buffer.sampleRate)), buffer.sampleRate, TARGET_SAMPLE_RATE);
  }
  return { wav: encodeWav(mono, TARGET_SAMPLE_RATE), seconds, trimmed: buffer.duration > MAX_CLIP_SECONDS + 0.05 };
}

export async function fileToClip(file: File): Promise<Clip> {
  if (file.size === 0) throw new UserError("That file is empty.");
  if (file.size > MAX_INPUT_BYTES) throw new UserError("That file is over 60 MB. Pick a shorter recording.");
  if (/^(image|text)\//.test(file.type) || file.type === "application/pdf") {
    throw new UserError("That isn't an audio file. Pick an MP3, WAV, M4A or OGG file.");
  }
  const decoded = await decodeAudio(await file.arrayBuffer());
  return toClip(decoded);
}

export function titleFromFileName(name: string) {
  return name.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[_]+/g, " ").trim() || "Untitled drop";
}

/** POST the WAV to the API. Returns the share id. */
export async function uploadClip(clip: Clip, title: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`/api/drops?title=${encodeURIComponent(title)}`, {
      method: "POST",
      headers: { "Content-Type": "audio/wav" },
      body: new Blob([clip.wav], { type: "audio/wav" }),
    });
  } catch {
    throw new UserError("The upload didn't go through. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!res.ok || !data.id) throw new UserError(data.error ?? `The upload failed (error ${res.status}). Try again.`);
  return data.id;
}
