import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

export default function globalSetup() {
  if (!existsSync("e2e/fixtures/too-big-api.wav")) {
    execFileSync(process.execPath, ["scripts/make-fixtures.mjs"], { stdio: "inherit" });
  }
}
