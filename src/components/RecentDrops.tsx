"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatTime, timeAgo } from "@/lib/format";
import { MiniWave } from "./MiniWave";

interface Item {
  id: string;
  title: string;
  durationMs: number | null;
  peaks: number[];
  createdAt: string;
}

export function RecentDrops() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/drops", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ drops: Item[] }>) : Promise.reject(r.status)))
      .then((d: { drops: Item[] }) => alive && setItems(d.drops))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section className="recent" aria-labelledby="recent-title">
      <h2 id="recent-title">Recent drops</h2>
      {failed ? (
        <p className="muted">Recent drops couldn&apos;t be loaded. Refresh to try again.</p>
      ) : items === null ? (
        <ul className="recent-list" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="recent-item is-skeleton" />
          ))}
        </ul>
      ) : items.length === 0 ? (
        <p className="muted">Nothing shared in the last 7 days. Yours can be the first.</p>
      ) : (
        <ul className="recent-list" data-testid="recent-list">
          {items.map((d) => (
            <li key={d.id}>
              <Link className="recent-item" href={`/s/${d.id}`} prefetch={false}>
                <span className="recent-title">{d.title}</span>
                <MiniWave peaks={d.peaks} />
                <span className="recent-meta">
                  <span className="num">{formatTime((d.durationMs ?? 0) / 1000)}</span>
                  <span>{timeAgo(d.createdAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
