import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const drops = pgTable(
  "drops",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    audioKey: text("audio_key").notNull(),
    status: text("status", { enum: ["processing", "ready", "failed"] }).notNull().default("processing"),
    durationMs: integer("duration_ms"),
    peaks: jsonb("peaks").$type<number[]>(),
    error: text("error"),
    sizeBytes: integer("size_bytes").notNull(),
    ipHash: text("ip_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    check("drops_status_check", sql`${t.status} in ('processing', 'ready', 'failed')`),
    index("drops_status_created_idx").on(t.status, t.createdAt.desc()),
    index("drops_ip_created_idx").on(t.ipHash, t.createdAt),
  ],
);

export type Drop = typeof drops.$inferSelect;
