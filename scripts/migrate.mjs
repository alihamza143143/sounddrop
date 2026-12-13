// Apply Drizzle migrations to the database in DATABASE_URL (read from the env or .dev.vars).
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { readFileSync, existsSync } from "node:fs";

let url = process.env.DATABASE_URL;
if (!url && existsSync(".dev.vars")) {
  const line = readFileSync(".dev.vars", "utf8").split(/\r?\n/).find((l) => l.startsWith("DATABASE_URL="));
  url = line?.slice("DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
}
if (!url) {
  console.error("DATABASE_URL is not set (env or .dev.vars).");
  process.exit(1);
}
await migrate(drizzle({ client: neon(url) }), { migrationsFolder: "./drizzle" });
console.log("Migrations applied.");
