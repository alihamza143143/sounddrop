import { describe, expect, it } from "vitest";
import { encodeWav, parseWav, WavError } from "../src/lib/wav";

function header(buf: ArrayBuffer, offset: number, len: number) {
  return String.fromCharCode(...new Uint8Array(buf, offset, len));
}

describe("encodeWav", () => {
  it("writes a standard 44-byte mono 16-bit PCM header", () => {
    const wav = encodeWav(new Float32Array(100), 22050);
    const v = new DataView(wav);
    expect(wav.byteLength).toBe(44 + 200);
    expect(header(wav, 0, 4)).toBe("RIFF");
    expect(v.getUint32(4, true)).toBe(36 + 200);
    expect(header(wav, 8, 4)).toBe("WAVE");
    expect(header(wav, 12, 4)).toBe("fmt ");
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1); // PCM
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(22050);
    expect(v.getUint32(28, true)).toBe(22050 * 2); // byte rate
    expect(v.getUint16(32, true)).toBe(2); // block align
    expect(v.getUint16(34, true)).toBe(16);
    expect(header(wav, 36, 4)).toBe("data");
    expect(v.getUint32(40, true)).toBe(200);
  });

  it("scales and clamps samples to the int16 range", () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 0.5, 2, -3]), 8000);
    const s = new Int16Array(wav, 44);
    expect(Array.from(s)).toEqual([0, 32767, -32768, 16384, 32767, -32768]);
  });

  it("keeps 30 s at 22.05 kHz under 1.5 MB", () => {
    const wav = encodeWav(new Float32Array(30 * 22050), 22050);
    expect(wav.byteLength).toBeLessThan(1.5 * 1024 * 1024);
  });
});

describe("parseWav", () => {
  it("round-trips what encodeWav writes", () => {
    const info = parseWav(encodeWav(new Float32Array(22050 * 2), 22050));
    expect(info).toMatchObject({
      sampleRate: 22050,
      channels: 1,
      bitsPerSample: 16,
      dataOffset: 44,
      dataLength: 22050 * 2 * 2,
      frames: 22050 * 2,
      durationMs: 2000,
    });
  });

  it("skips unknown chunks before data (e.g. LIST)", () => {
    const base = new Uint8Array(encodeWav(new Float32Array(10), 8000));
    const list = new Uint8Array([0x4c, 0x49, 0x53, 0x54, 3, 0, 0, 0, 1, 2, 3, 0]); // odd size + pad byte
    const out = new Uint8Array(base.length + list.length);
    out.set(base.subarray(0, 36));
    out.set(list, 36);
    out.set(base.subarray(36), 36 + list.length);
    new DataView(out.buffer).setUint32(4, out.length - 8, true);
    const info = parseWav(out.buffer);
    expect(info.dataOffset).toBe(44 + list.length);
    expect(info.frames).toBe(10);
  });

  it("rejects files that are not WAV", () => {
    const junk = new TextEncoder().encode("this is definitely not audio, just some text").buffer;
    expect(() => parseWav(junk)).toThrow(WavError);
    expect(() => parseWav(junk)).toThrow(/not a WAV file/i);
  });

  it("rejects non 16-bit PCM", () => {
    const wav = encodeWav(new Float32Array(10), 8000);
    new DataView(wav).setUint16(34, 8, true);
    expect(() => parseWav(wav)).toThrow(/16-bit PCM/);
  });

  it("rejects a data chunk that runs past the end of the file", () => {
    const wav = encodeWav(new Float32Array(10), 8000);
    new DataView(wav).setUint32(40, 1_000_000, true);
    expect(() => parseWav(wav)).toThrow(/truncated/i);
  });

  it("rejects a missing data chunk", () => {
    const wav = encodeWav(new Float32Array(10), 8000).slice(0, 36);
    expect(() => parseWav(wav)).toThrow(/no audio data/i);
  });
});
