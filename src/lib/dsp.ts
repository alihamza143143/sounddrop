/** Fallback DSP for browsers where OfflineAudioContext can't render at 22.05 kHz. */

export function downmix(channels: Float32Array[], maxFrames: number): Float32Array {
  const frames = Math.min(maxFrames, ...channels.map((c) => c.length));
  const out = new Float32Array(frames);
  for (const ch of channels) for (let i = 0; i < frames; i++) out[i] += ch[i];
  if (channels.length > 1) for (let i = 0; i < frames; i++) out[i] /= channels.length;
  return out;
}

/** Linear-interpolation resampler with a simple box low-pass when downsampling. */
export function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input.slice();
  const ratio = fromRate / toRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  const window = Math.max(1, Math.floor(ratio)); // average neighbours to cut aliasing
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    let sum = 0;
    let n = 0;
    for (let k = 0; k < window && i0 + k < input.length; k++) {
      const a = input[i0 + k];
      const b = input[Math.min(i0 + k + 1, input.length - 1)];
      sum += a + (b - a) * frac;
      n++;
    }
    out[i] = n ? sum / n : 0;
  }
  return out;
}
