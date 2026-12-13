import { describe, expect, it } from "vitest";
import { downmix, resampleLinear } from "../src/lib/dsp";

describe("downmix", () => {
  it("averages channels and trims to maxFrames", () => {
    const l = new Float32Array([1, 0.5, 0, 1]);
    const r = new Float32Array([0, 0.5, 1, 1]);
    expect(Array.from(downmix([l, r], 3))).toEqual([0.5, 0.5, 0.5]);
  });
  it("passes mono through", () => {
    expect(Array.from(downmix([new Float32Array([0.25, -0.25])], 10))).toEqual([0.25, -0.25]);
  });
});

describe("resampleLinear", () => {
  it("halves the length going 44.1 kHz to 22.05 kHz", () => {
    const out = resampleLinear(new Float32Array(44100), 44100, 22050);
    expect(out.length).toBe(22050);
  });
  it("keeps a DC signal unchanged", () => {
    const out = resampleLinear(new Float32Array(1000).fill(0.5), 48000, 22050);
    expect(out.every((s) => Math.abs(s - 0.5) < 1e-6)).toBe(true);
  });
  it("is a no-op copy at the same rate", () => {
    const input = new Float32Array([0.1, 0.2, 0.3]);
    const out = resampleLinear(input, 22050, 22050);
    expect(Array.from(out)).toEqual(Array.from(input));
    expect(out).not.toBe(input);
  });
});
