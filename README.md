# SoundDrop

Drop an audio file, get a share link with a waveform player. The first 30 seconds are kept, and links last 7 days.

**Live:** https://sounddrop.alihamza891840.workers.dev

![Share page with the waveform player](docs/share-page.png)

It's a small learning project. I built it to learn Cloudflare Workers, Hono, Drizzle and Queues end to end on something real, not as production experience.

## What happens when you share a clip

1. **In the browser:** the file is decoded with the Web Audio API, trimmed to 30 s, mixed down to mono, resampled to 22.05 kHz with an `OfflineAudioContext`, and encoded as a 16-bit WAV (about 1.3 MB at most). The "Try a sample" buttons make a synth chord, a drum loop and an arpeggio in code and send them down the same path.
2. **Upload (`POST /api/drops`, Hono):** checks the size (2 MB max, streamed so bigger bodies are cut off early), the WAV header and a per-IP hourly limit. It then saves a `processing` row in Postgres, stores the WAV in Workers KV (with a 7-day expiry) and sends a message to a Queue.
3. **Queue consumer:** reads the WAV from KV, fully validates it (16-bit PCM, mono or stereo, 8-48 kHz, at most 30 s, data chunk inside the file), computes 200 peaks and the duration, and marks the drop `ready`. Bad input becomes `failed` with a reason the share page shows. Infrastructure errors are retried with backoff, up to 5 attempts. That includes the case where KV hasn't propagated the new file to the consumer's location yet.
4. **Share page (`/s/[id]`):** polls until ready, then draws the waveform on a canvas (sharp on high-DPI screens). You can tap or drag to seek, use the arrow keys, and copy the link. Audio is served from KV with HTTP Range support, which iOS Safari needs for playback and seeking.

## Stack and why each piece is there

| Piece | Why |
|---|---|
| **Next.js 16 (App Router) on Cloudflare Workers** via `@opennextjs/cloudflare` | One deploy for the pages and the API. Runs at the edge, close to whoever opens the link. |
| **Hono** mounted at `app/api/[[...route]]` | A small, typed router for the API, using standard `Request`/`Response`. |
| **Custom Worker entry** (`worker.ts`) | OpenNext only builds a `fetch` handler. This file re-uses it and adds the Queue consumer, so it is one Worker with one deploy. |
| **PostgreSQL on Neon + Drizzle ORM** | Drops, status, peaks (`jsonb`) and the rate limit. The Neon HTTP driver works from Workers without a TCP pool. The migration lives in `drizzle/`. |
| **Workers KV** | Stores the WAV files (1.3 MB at most) with a 7-day `expirationTtl`, so they delete themselves. I planned to use R2, but R2 needs a billing method on the account even on its free tier. KV is on the free Workers plan. The trade-offs are covered in "What I learned". |
| **Cloudflare Queues** | Moves the waveform work off the upload request. Retries come built in. |
| **Vitest + Playwright** | Unit tests for the WAV encoder/parser, peaks and resampler. An end-to-end smoke test runs against the live site. |

## Limits

- 30 seconds and 2 MB per clip, checked on the server as well as in the browser.
- 10 uploads per hour per IP, and 100 a day in total to stay inside KV's free limits. IPs are stored only as a salted SHA-256 hash.
- Audio and links expire after 7 days. No accounts, no cookies.

## Run it locally

Needs Node 24, a free Neon project and a Cloudflare account (for `wrangler`).

```bash
npm install
cp .dev.vars.example .dev.vars        # fill in DATABASE_URL and IP_SALT
npm run db:migrate                    # creates the drops table
npm run preview                       # builds and runs in the Workers runtime (local KV + Queue)
```

Open http://localhost:8787. `npm run dev` also works for UI work, but the Queue consumer only runs under `preview`.

## Deploy

```bash
npx wrangler kv namespace create sounddrop-audio   # put the id in wrangler.jsonc
npx wrangler queues create sounddrop-jobs
npx wrangler secret put DATABASE_URL
npx wrangler secret put IP_SALT
npm run deploy
```

## Tests

```bash
npm test                                                         # unit tests
BASE_URL=http://localhost:8787 npx playwright test --headed      # smoke test (local preview)
gh workflow run smoke --field base_url=<live url>                # same smoke test on Linux CI
```

The smoke test uploads a real MP3, a real WAV, a 45 s file (it must be trimmed to 30 s) and a generated sample. It then checks that processing turns into ready, the waveform draws, playback starts, seeking lands in the right place, and the link opens in a fresh browser. It covers 360 px and 1280 px, in Chromium and WebKit. It also checks the error paths: a non-audio file, a body over 2 MB, a clip over 30 s that fails in the queue job, and an unknown link. Playwright's WebKit on Windows has no Web Audio API, so the WebKit upload tests run in the Linux workflow.

## What I learned building this

_Draft notes, to be rewritten in my own words:_

- OpenNext builds the Worker with only a `fetch` handler. To add a Queue consumer to the same Worker, you point `main` at your own entry file that imports the generated handler and adds `queue()`.
- iOS Safari needs HTTP Range responses (206 with `Content-Range`) to play and seek audio. KV has no ranged reads, so the audio route slices the value itself.
- KV is eventually consistent. A value written in one location can take a while to show up in another, so the queue consumer treats "not found" as "retry soon", not as a failure.
- R2 needs a billing method on the account even for its free tier. KV, D1 and Queues don't.
- Playwright's WebKit on Windows ships without the Web Audio API, so it can't stand in for Safari there. The WebKit tests for the encoder run on Linux in CI.
- Decorative SVG built from `Math.sin` caused a hydration mismatch, because float attributes printed differently on the server and the client. Rounding the values fixed it.
