/** Peak amplitude per bucket (0..1) across all channels of interleaved int16 samples. */
export function computePeaks(samples: Int16Array, channels: number, count: number): number[] {
  if (!Number.isInteger(channels) || channels < 1) throw new Error("channels must be a positive integer");
  const frames = Math.floor(samples.length / channels);
  if (frames === 0) throw new Error("The clip has no samples.");

  const peaks = new Array<number>(count).fill(0);
  for (let b = 0; b < count; b++) {
    let start = Math.floor((b * frames) / count);
    let end = Math.floor(((b + 1) * frames) / count);
    if (end <= start) end = Math.min(frames, start + 1); // fewer frames than buckets
    if (start >= frames) start = frames - 1;
    let max = 0;
    for (let i = start * channels; i < end * channels; i++) {
      const a = Math.abs(samples[i]);
      if (a > max) max = a;
    }
    peaks[b] = Math.min(1, Math.round((max / 32768) * 1000) / 1000);
  }
  // A full-scale positive sample is 32767; treat it as 1 so loud clips reach the top.
  return peaks.map((p) => (p >= 0.999 ? 1 : p));
}

/** Shrink a peaks array to at most `target` values, keeping the max of each group. */
export function downsamplePeaks(peaks: number[], target: number): number[] {
  if (peaks.length <= target) return peaks.slice();
  const out: number[] = [];
  for (let b = 0; b < target; b++) {
    const start = Math.floor((b * peaks.length) / target);
    const end = Math.floor(((b + 1) * peaks.length) / target);
    let max = 0;
    for (let i = start; i < end; i++) max = Math.max(max, peaks[i]);
    out.push(max);
  }
  return out;
}
