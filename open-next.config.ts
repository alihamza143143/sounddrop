import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache needed: every page in this app is dynamic or client-rendered.
export default defineCloudflareConfig({});
