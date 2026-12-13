"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatTime, timeAgo } from "@/lib/format";
import { Waveform } from "./Waveform";

interface Drop {
  id: string;
  title: string;
  status: "processing" | "ready" | "failed";
  durationMs: number | null;
  peaks: number[] | null;
  error: string | null;
  createdAt: string;
}

type Load = { kind: "loading" } | { kind: "missing"; message: string } | { kind: "error" } | { kind: "drop"; drop: Drop };

const POLL_MS = 1000;
const SLOW_AFTER = 20; // polls

export function Player({ id }: { id: string }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [polls, setPolls] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let n = 0;
    const tick = async () => {
      try {
        const res = await fetch(`/api/drops/${id}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as Partial<Drop> & { error?: string };
        if (!alive) return;
        if (res.status === 404) return setLoad({ kind: "missing", message: data.error ?? "This drop does not exist or has expired." });
        if (!res.ok) throw new Error(String(res.status));
        setLoad({ kind: "drop", drop: data as Drop });
        if ((data as Drop).status === "processing" && n < 120) {
          n += 1;
          setPolls(n);
          timer = setTimeout(tick, POLL_MS);
        }
      } catch {
        if (!alive) return;
        if (n < 120) {
          n += 1;
          timer = setTimeout(tick, POLL_MS * 2);
        } else setLoad({ kind: "error" });
      }
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id]);

  if (load.kind === "loading") return <PlayerShell title="Loading…" />;
  if (load.kind === "missing")
    return (
      <PlayerShell title="Drop not found">
        <p className="muted">{load.message} Links last 7 days.</p>
      </PlayerShell>
    );
  if (load.kind === "error")
    return (
      <PlayerShell title="Can't reach SoundDrop">
        <p className="muted">Check your connection and refresh the page.</p>
      </PlayerShell>
    );

  const { drop } = load;
  if (drop.status === "processing")
    return (
      <PlayerShell title={drop.title}>
        <div className="processing" data-testid="processing">
          <span className="rec-dot" aria-hidden="true" />
          <span>{polls > SLOW_AFTER ? "Still building the waveform. This is taking longer than usual…" : "Processing… building the waveform"}</span>
        </div>
      </PlayerShell>
    );
  if (drop.status === "failed")
    return (
      <PlayerShell title={drop.title}>
        <div className="failed" role="alert" data-testid="failed">
          <p>This clip couldn&apos;t be processed.</p>
          <p className="muted">{drop.error ?? "Unknown error."}</p>
        </div>
      </PlayerShell>
    );
  return <ReadyPlayer drop={drop} />;
}

function PlayerShell({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <article className="player">
      <h1 className="drop-title">{title}</h1>
      {children}
      <p className="make-your-own">
        <Link href="/">Make your own drop</Link>
      </p>
    </article>
  );
}

function ReadyPlayer({ drop }: { drop: Drop }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const duration = (drop.durationMs ?? 0) / 1000;

  // Smooth playhead while playing.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      if (audioRef.current) setTime(audioRef.current.currentTime);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const seek = useCallback((t: number) => {
    setTime(t);
    const a = audioRef.current;
    if (!a) return;
    try {
      a.currentTime = t; // before metadata loads this sets the start position (iOS)
    } catch {
      /* ignored: applied once the audio loads */
    }
  }, []);

  async function toggle() {
    const a = audioRef.current;
    if (!a) return;
    setPlayError(null);
    if (a.paused) {
      if (a.ended || time >= duration - 0.05) seek(0);
      try {
        await a.play(); // must be inside the tap handler for iOS
      } catch {
        setPlayError("Playback didn't start. Tap play again.");
      }
    } else a.pause();
  }

  async function copyLink() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = document.createElement("input");
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <article className="player" data-testid="player">
      <h1 className="drop-title">{drop.title}</h1>
      <p className="drop-meta">
        <span className="num">{formatTime(duration)}</span> long, shared {timeAgo(drop.createdAt)}
      </p>

      <Waveform peaks={drop.peaks ?? []} time={time} duration={duration} onSeek={seek} />

      <div className="controls">
        <button type="button" className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play"} data-testid="play">
          {playing ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
            </svg>
          )}
        </button>
        <span className="clock num" data-testid="clock">
          {formatTime(time)} / {formatTime(duration)}
        </span>
        <button type="button" className="chip copy" onClick={copyLink} data-testid="copy">
          {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
      {playError && <p className="status is-error">{playError}</p>}

      <audio
        ref={audioRef}
        src={`/api/drops/${drop.id}/audio`}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          if (audioRef.current) setTime(audioRef.current.currentTime);
        }}
        onEnded={() => {
          setPlaying(false);
          setTime(duration);
        }}
        onSeeked={() => audioRef.current && setTime(audioRef.current.currentTime)}
        onError={() => setPlayError("The audio file couldn't be loaded. It may have expired.")}
      />

      <p className="make-your-own">
        <Link href="/">Make your own drop</Link>
      </p>
    </article>
  );
}
