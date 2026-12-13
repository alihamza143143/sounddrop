"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { fileToClip, titleFromFileName, toClip, uploadClip, UserError, type Clip } from "@/lib/audio-client";
import { SAMPLES } from "@/lib/samples";

type State = { kind: "idle" } | { kind: "working"; step: string } | { kind: "error"; message: string };

// Decorative idle waveform behind the drop zone text.
const IDLE = Array.from({ length: 64 }, (_, i) => {
  const v = Math.abs(Math.sin(i * 0.37) * 0.6 + Math.sin(i * 1.13) * 0.3 + Math.sin(i * 0.07) * 0.25);
  return Math.round(Math.min(1, 0.12 + v * 0.8) * 100) / 100; // rounded: identical on server and client
});

export function Uploader() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [over, setOver] = useState(false);
  const busy = state.kind === "working";

  async function run(makeClip: () => Promise<Clip>, title: string) {
    try {
      setState({ kind: "working", step: "Converting to a 30-second WAV…" });
      const clip = await makeClip();
      setState({ kind: "working", step: clip.trimmed ? "Uploading the first 30 seconds…" : "Uploading…" });
      const id = await uploadClip(clip, title);
      setState({ kind: "working", step: "Uploaded. Opening your link…" });
      router.push(`/s/${id}`);
    } catch (err) {
      console.warn(err);
      const message = err instanceof UserError ? err.message : "Something went wrong while preparing the audio. Try another file.";
      setState({ kind: "error", message });
    }
  }

  function onFile(file: File | undefined | null) {
    if (!file || busy) return;
    void run(() => fileToClip(file), titleFromFileName(file.name));
  }

  return (
    <section className="uploader" aria-label="Share a clip">
      <label
        className={`dropzone${over ? " is-over" : ""}${busy ? " is-busy" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFile(e.dataTransfer.files?.[0]);
        }}
      >
        <svg className="dropzone-wave" viewBox="0 0 192 60" preserveAspectRatio="none" aria-hidden="true">
          {IDLE.map((p, i) => (
            <rect key={i} x={i * 3} y={(3000 - p * 2700) / 100} width={2} height={(p * 5400) / 100} rx={1} />
          ))}
        </svg>
        <span className="dropzone-text">
          <span className="dropzone-main">{busy ? "Working…" : "Choose an audio file"}</span>
          <span className="dropzone-sub">or drop one here</span>
        </span>
        <input
          ref={inputRef}
          className="visually-hidden"
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.oga,.aac,.flac"
          disabled={busy}
          data-testid="file-input"
          onChange={(e) => {
            onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <p className="hint">MP3, WAV, M4A or OGG. The first 30 seconds are kept, and links last 7 days.</p>

      <div className="samples">
        <p className="samples-intro">No audio file on this device? Try a sound made right here in your browser:</p>
        <div className="sample-buttons">
          {SAMPLES.map((s) => (
            <button key={s.key} type="button" className="chip" disabled={busy} onClick={() => run(async () => toClip(await s.render()), s.title)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <p className={`status${state.kind === "error" ? " is-error" : ""}`} role="status" aria-live="polite" data-testid="upload-status">
        {state.kind === "working" ? state.step : state.kind === "error" ? state.message : ""}
      </p>
    </section>
  );
}
