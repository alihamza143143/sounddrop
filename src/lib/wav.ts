/** 16-bit PCM WAV encode (browser) and parse/validate (server). No dependencies. */

export class WavError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WavError";
  }
}

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** Byte offset of the first sample. */
  dataOffset: number;
  /** Bytes of sample data. */
  dataLength: number;
  frames: number;
  durationMs: number;
}

/** Encode mono float samples (-1..1) as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const v = new DataView(buffer);
  const ascii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(offset + i, s.charCodeAt(i));
  };
  ascii(0, "RIFF");
  v.setUint32(4, 36 + dataLength, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  v.setUint32(40, dataLength, true);
  for (let i = 0, o = 44; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(o, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
  }
  return buffer;
}

function fourcc(v: DataView, offset: number) {
  return String.fromCharCode(v.getUint8(offset), v.getUint8(offset + 1), v.getUint8(offset + 2), v.getUint8(offset + 3));
}

/** Parse and validate a 16-bit PCM WAV. Throws WavError with a human-readable reason. */
export function parseWav(buffer: ArrayBuffer): WavInfo {
  const v = new DataView(buffer);
  if (buffer.byteLength < 12 || fourcc(v, 0) !== "RIFF" || fourcc(v, 8) !== "WAVE") {
    throw new WavError("This is not a WAV file (missing the RIFF/WAVE header).");
  }

  let fmt: { format: number; channels: number; sampleRate: number; bitsPerSample: number; blockAlign: number } | null = null;
  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const id = fourcc(v, offset);
    const size = v.getUint32(offset + 4, true);
    const body = offset + 8;

    if (id === "fmt ") {
      if (size < 16 || body + 16 > buffer.byteLength) throw new WavError("The WAV format chunk is too short.");
      fmt = {
        format: v.getUint16(body, true),
        channels: v.getUint16(body + 2, true),
        sampleRate: v.getUint32(body + 4, true),
        blockAlign: v.getUint16(body + 12, true),
        bitsPerSample: v.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (!fmt) throw new WavError("The WAV file has audio data before its format chunk.");
      // 0xFFFE = WAVE_FORMAT_EXTENSIBLE; accept it only as plain 16-bit integer PCM.
      if ((fmt.format !== 1 && fmt.format !== 0xfffe) || fmt.bitsPerSample !== 16) {
        throw new WavError(`Only 16-bit PCM WAV is accepted (this file is format ${fmt.format}, ${fmt.bitsPerSample}-bit).`);
      }
      if (fmt.channels < 1 || fmt.channels > 2) throw new WavError(`Only mono or stereo is accepted (this file has ${fmt.channels} channels).`);
      if (fmt.sampleRate < 8000 || fmt.sampleRate > 48000) throw new WavError(`Sample rate ${fmt.sampleRate} Hz is outside 8-48 kHz.`);
      if (fmt.blockAlign !== fmt.channels * 2) throw new WavError("The WAV block alignment does not match its channels.");
      if (body + size > buffer.byteLength) throw new WavError("The WAV file is truncated (the data chunk runs past the end of the file).");
      const frames = Math.floor(size / fmt.blockAlign);
      return {
        sampleRate: fmt.sampleRate,
        channels: fmt.channels,
        bitsPerSample: fmt.bitsPerSample,
        dataOffset: body,
        dataLength: frames * fmt.blockAlign,
        frames,
        durationMs: Math.round((frames / fmt.sampleRate) * 1000),
      };
    }
    offset = body + size + (size % 2); // chunks are word-aligned
  }
  throw new WavError("The WAV file has no audio data chunk.");
}

/** Cheap check used by the upload API before the full parse in the queue consumer. */
export function looksLikeWav(head: Uint8Array) {
  if (head.length < 12) return false;
  const s = (a: number) => String.fromCharCode(head[a], head[a + 1], head[a + 2], head[a + 3]);
  return s(0) === "RIFF" && s(8) === "WAVE";
}
