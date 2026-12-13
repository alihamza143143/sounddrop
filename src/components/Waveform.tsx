"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/format";

const PLAYED = "#f2b43c";
const UNPLAYED = "#4b505c";
const HEAD = "#eceae4";

interface Props {
  peaks: number[];
  /** Current position, seconds. */
  time: number;
  duration: number;
  onSeek: (seconds: number) => void;
}

/** Resample peaks to `n` bars (max of each group, or nearest when stretching). */
function fit(peaks: number[], n: number) {
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * peaks.length) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * peaks.length) / n));
    let m = 0;
    for (let j = a; j < b && j < peaks.length; j++) m = Math.max(m, peaks[j]);
    out[i] = m;
  }
  return out;
}

export function Waveform({ peaks, time, duration, onSeek }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 });
  const dragging = useRef(false);

  // Track the CSS size and device pixel ratio so the canvas stays sharp on retina screens.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height), dpr: Math.min(window.devicePixelRatio || 1, 3) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || !size.w || !size.h) return;
    el.width = Math.round(size.w * size.dpr);
    el.height = Math.round(size.h * size.dpr);
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);

    const barW = 2;
    const gap = 1;
    const n = Math.max(1, Math.floor(size.w / (barW + gap)));
    const bars = fit(peaks, n);
    const loudest = Math.max(0.05, ...bars); // scale to the clip's loudest point, like most players
    const step = size.w / n;
    const mid = size.h / 2;
    const progressX = duration > 0 ? (Math.min(time, duration) / duration) * size.w : 0;

    for (let i = 0; i < n; i++) {
      const x = i * step;
      const h = Math.max(2, (bars[i] / loudest) * (size.h - 6) * 0.92);
      ctx.fillStyle = x + barW / 2 <= progressX ? PLAYED : UNPLAYED;
      ctx.fillRect(x, mid - h / 2, Math.max(1, step - gap), h);
    }
    ctx.fillStyle = HEAD;
    ctx.fillRect(Math.min(size.w - 2, Math.max(0, progressX - 1)), 0, 2, size.h);
  }, [peaks, time, duration, size]);

  const seekFromEvent = useCallback(
    (clientX: number) => {
      const el = canvasRef.current;
      if (!el || duration <= 0) return;
      const r = el.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      onSeek(f * duration);
    },
    [duration, onSeek],
  );

  return (
    <canvas
      ref={canvasRef}
      className="waveform"
      data-testid="waveform"
      role="slider"
      tabIndex={0}
      aria-label="Playback position. Tap or drag to seek."
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        seekFromEvent(e.clientX);
      }}
      onPointerMove={(e) => dragging.current && seekFromEvent(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onKeyDown={(e) => {
        const jump = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (jump) onSeek(Math.min(duration, Math.max(0, time + jump)));
        else if (e.key === "Home") onSeek(0);
        else if (e.key === "End") onSeek(duration);
        else return;
        e.preventDefault();
      }}
    />
  );
}
