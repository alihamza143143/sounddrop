// Generates the audio files the smoke test uploads. All self-made, no licence questions.
//   e2e/fixtures/tone-sweep.mp3   8 s stereo 44.1 kHz MP3 (real MP3 via lamejs)
//   e2e/fixtures/chords.wav       6 s stereo 44.1 kHz 16-bit WAV
//   e2e/fixtures/long-45s.wav     45 s mono WAV (browser must trim it to 30 s)
//   e2e/fixtures/not-audio.mp3    a text file with an .mp3 name
//   e2e/fixtures/too-long-api.wav 40 s at 22.05 kHz (1.7 MB): passes the upload limit, must fail in the queue job
//   e2e/fixtures/too-big-api.wav  2.5 MB WAV: must be rejected by the API with 413
import { Mp3Encoder } from "@breezystack/lamejs";
import { mkdirSync, writeFileSync } from "node:fs";

const dir = "e2e/fixtures";
mkdirSync(dir, { recursive: true });

function wav(channels, rate, frames, fn) {
  const data = frames * channels * 2;
  const b = Buffer.alloc(44 + data);
  b.write("RIFF", 0); b.writeUInt32LE(36 + data, 4); b.write("WAVE", 8);
  b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * channels * 2, 28); b.writeUInt16LE(channels * 2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(data, 40);
  let o = 44;
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++, o += 2) {
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(fn(i / rate, c) * 32767))), o);
  }
  return b;
}

const env = (t, len) => Math.min(1, t * 20) * Math.min(1, (len - t) * 4);

// Chords: three triads, one per 2 s, left/right slightly different.
const chords = [[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 261.63]];
writeFileSync(`${dir}/chords.wav`, wav(2, 44100, 44100 * 6, (t, c) => {
  const notes = chords[Math.min(2, Math.floor(t / 2))];
  const local = t % 2;
  const amp = Math.min(1, local * 30) * Math.exp(-local * 1.2) * 0.25;
  return notes.reduce((s, f) => s + Math.sin(2 * Math.PI * f * (c ? 1.002 : 1) * t), 0) * amp;
}));

writeFileSync(`${dir}/long-45s.wav`, wav(1, 22050, 22050 * 45, (t) => Math.sin(2 * Math.PI * 220 * t) * 0.3 * (0.6 + 0.4 * Math.sin(t))));
writeFileSync(`${dir}/too-long-api.wav`, wav(1, 22050, 22050 * 40, (t) => Math.sin(2 * Math.PI * 330 * t) * 0.3));
writeFileSync(`${dir}/too-big-api.wav`, wav(1, 44100, Math.ceil((2.5 * 1024 * 1024) / 2), (t) => Math.sin(2 * Math.PI * 440 * t) * 0.2));
writeFileSync(`${dir}/not-audio.mp3`, "This is a plain text file pretending to be an MP3.\n".repeat(50));

// MP3: an 8 s rising sweep with pulses, encoded at 128 kbps.
const rate = 44100, seconds = 8, n = rate * seconds;
const left = new Int16Array(n), right = new Int16Array(n);
let phase = 0;
for (let i = 0; i < n; i++) {
  const t = i / rate;
  phase += (2 * Math.PI * (110 * Math.pow(8, t / seconds))) / rate;
  const pulse = 0.55 + 0.45 * Math.sin(2 * Math.PI * 2 * t);
  const s = Math.sin(phase) * 0.35 * pulse * env(t, seconds);
  left[i] = Math.round(s * 32767);
  right[i] = Math.round(s * 0.8 * 32767);
}
const enc = new Mp3Encoder(2, rate, 128);
const parts = [];
for (let i = 0; i < n; i += 1152) {
  const chunk = enc.encodeBuffer(left.subarray(i, i + 1152), right.subarray(i, i + 1152));
  if (chunk.length) parts.push(Buffer.from(chunk));
}
parts.push(Buffer.from(enc.flush()));
writeFileSync(`${dir}/tone-sweep.mp3`, Buffer.concat(parts));
console.log("fixtures written");
