/** Sample sounds made in code with the Web Audio API (no licence questions). */
import { offlineContext, renderOffline } from "./audio-client";

const RATE = 44100;

function noise(ctx: BaseAudioContext, seconds: number, seed: number) {
  const buf = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = seed >>> 0;
  for (let i = 0; i < d.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0; // tiny LCG so every render is identical
    d[i] = (s / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function pan(ctx: OfflineAudioContext, value: number): AudioNode {
  if (typeof ctx.createStereoPanner === "function") {
    const p = ctx.createStereoPanner();
    p.pan.value = value;
    return p;
  }
  return ctx.createGain();
}

/** A slow Cmaj9 pad: detuned saws through a sweeping low-pass, with a little delay. */
async function synthChord(): Promise<AudioBuffer> {
  const seconds = 4.5;
  const ctx = offlineContext(2, Math.ceil(seconds * RATE), RATE);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 5;
  filter.frequency.setValueAtTime(280, 0);
  filter.frequency.exponentialRampToValueAtTime(2600, 0.7);
  filter.frequency.exponentialRampToValueAtTime(700, 3.6);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, 0);
  amp.gain.exponentialRampToValueAtTime(1, 0.06);
  amp.gain.setValueAtTime(1, 3.0);
  amp.gain.exponentialRampToValueAtTime(0.0001, 4.4);

  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.375;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.32;
  const wet = ctx.createGain();
  wet.gain.value = 0.3;

  filter.connect(amp);
  amp.connect(ctx.destination);
  amp.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(ctx.destination);

  const notes = [130.81, 164.81, 196.0, 246.94, 293.66];
  notes.forEach((freq, i) => {
    const p = pan(ctx, (i / (notes.length - 1)) * 0.8 - 0.4);
    p.connect(filter);
    for (const cents of [-8, 8]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = freq;
      osc.detune.value = cents;
      const g = ctx.createGain();
      g.gain.value = 0.055;
      osc.connect(g).connect(p);
      osc.start(0);
      osc.stop(seconds);
    }
  });
  return renderOffline(ctx);
}

/** Two bars of drums at 120 BPM: kick, snare and hats. */
async function drumLoop(): Promise<AudioBuffer> {
  const step = 0.125; // 16th notes
  const seconds = 32 * step + 0.4;
  const ctx = offlineContext(2, Math.ceil(seconds * RATE), RATE);
  const comp = ctx.createDynamicsCompressor();
  const master = ctx.createGain();
  master.gain.value = 0.85;
  comp.connect(master).connect(ctx.destination);
  const noiseBuf = noise(ctx, 0.5, 7);

  const kick = (t: number) => {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    osc.connect(g).connect(comp);
    osc.start(t);
    osc.stop(t + 0.5);
  };
  const snare = (t: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    src.connect(hp).connect(g).connect(comp);
    src.start(t);
    src.stop(t + 0.25);
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.value = 190;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.45, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    body.connect(bg).connect(comp);
    body.start(t);
    body.stop(t + 0.12);
  };
  const hat = (t: number, open: boolean) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(open ? 0.22 : 0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.22 : 0.045));
    src.connect(hp).connect(g).connect(comp);
    src.start(t);
    src.stop(t + 0.3);
  };

  for (let i = 0; i < 32; i++) {
    const t = i * step;
    if ([0, 8, 10, 16, 24, 27].includes(i)) kick(t);
    if (i % 8 === 4) snare(t);
    if (i % 2 === 0) hat(t, i % 8 === 6);
  }
  return renderOffline(ctx);
}

/** A plucky arpeggio over a sine bass: A minor then F major. */
async function arpeggio(): Promise<AudioBuffer> {
  const step = 0.125;
  const seconds = 32 * step + 0.5;
  const ctx = offlineContext(2, Math.ceil(seconds * RATE), RATE);
  const out = ctx.createGain();
  out.gain.value = 0.9;
  out.connect(ctx.destination);

  const bars = [
    { bass: 55.0, arp: [220.0, 261.63, 329.63, 440.0, 523.25, 440.0, 329.63, 261.63] },
    { bass: 43.65, arp: [174.61, 220.0, 261.63, 349.23, 440.0, 349.23, 261.63, 220.0] },
  ];
  bars.forEach((bar, b) => {
    const t0 = b * 16 * step;
    const bass = ctx.createOscillator();
    bass.type = "sine";
    bass.frequency.value = bar.bass;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t0);
    bg.gain.exponentialRampToValueAtTime(0.5, t0 + 0.02);
    bg.gain.setValueAtTime(0.5, t0 + 16 * step - 0.08);
    bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 16 * step);
    bass.connect(bg).connect(out);
    bass.start(t0);
    bass.stop(t0 + 16 * step + 0.01);

    for (let i = 0; i < 16; i++) {
      const t = t0 + i * step;
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = bar.arp[i % bar.arp.length];
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(3200, t);
      lp.frequency.exponentialRampToValueAtTime(600, t + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.13, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      const p = pan(ctx, i % 2 ? 0.35 : -0.35);
      osc.connect(lp).connect(g).connect(p).connect(out);
      osc.start(t);
      osc.stop(t + 0.14);
    }
  });
  return renderOffline(ctx);
}

export const SAMPLES = [
  { key: "chord", label: "Synth chord", title: "Synth chord (sample)", render: synthChord },
  { key: "drums", label: "Drum loop", title: "Drum loop (sample)", render: drumLoop },
  { key: "arp", label: "Arpeggio", title: "Arpeggio (sample)", render: arpeggio },
] as const;
