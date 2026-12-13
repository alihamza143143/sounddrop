import { describe, expect, it } from "vitest";
import { computePeaks, downsamplePeaks } from "../src/lib/peaks";

describe("computePeaks", () => {
  it("returns the requested number of buckets, normalised 0..1", () => {
    const samples = new Int16Array(1000).map((_, i) => (i < 500 ? 16384 : -32768));
    const peaks = computePeaks(samples, 1, 4);
    expect(peaks).toEqual([0.5, 0.5, 1, 1]);
  });

  it("takes the loudest sample across both channels", () => {
    // interleaved L,R: left quiet, right loud in the second half
    const samples = new Int16Array([100, 0, -200, 0, 0, 16384, 0, -32767]);
    const peaks = computePeaks(samples, 2, 2);
    expect(peaks[0]).toBeCloseTo(200 / 32768, 3);
    expect(peaks[1]).toBeCloseTo(32767 / 32768, 3);
  });

  it("gives silence as zeros and never NaN", () => {
    expect(computePeaks(new Int16Array(400), 1, 200)).toEqual(new Array(200).fill(0));
  });

  it("handles clips shorter than the bucket count", () => {
    const peaks = computePeaks(new Int16Array([32767, 0, 0]), 1, 200);
    expect(peaks).toHaveLength(200);
    expect(peaks.every((p) => Number.isFinite(p) && p >= 0 && p <= 1)).toBe(true);
    expect(Math.max(...peaks)).toBe(1);
  });

  it("rejects bad input", () => {
    expect(() => computePeaks(new Int16Array(0), 1, 200)).toThrow(/no samples/);
    expect(() => computePeaks(new Int16Array(10), 0, 200)).toThrow();
  });
});

describe("downsamplePeaks", () => {
  it("keeps the max of each group", () => {
    expect(downsamplePeaks([0.1, 0.9, 0.2, 0.3, 0.5, 0.4], 3)).toEqual([0.9, 0.3, 0.5]);
  });
  it("returns a copy when already small enough", () => {
    expect(downsamplePeaks([0.1, 0.2], 10)).toEqual([0.1, 0.2]);
  });
});
