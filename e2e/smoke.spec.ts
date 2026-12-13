import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";

const SHOTS = "smoke-shots";
mkdirSync(SHOTS, { recursive: true });
const fixture = (name: string) => `e2e/fixtures/${name}`;

/** Collect console errors and server errors; tests assert they stay empty. */
function watch(page: Page, allow: RegExp[] = []) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !allow.some((r) => r.test(m.text()))) problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", (r) => {
    const f = r.failure()?.errorText ?? "";
    // Media requests get aborted by the browser when seeking/pausing; that is normal.
    if (!/abort|cancel/i.test(f)) problems.push(`requestfailed: ${r.url()} ${f}`);
  });
  return problems;
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true });
}

async function noHorizontalScroll(page: Page) {
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(sw, "page must not scroll sideways").toBeLessThanOrEqual(iw);
}

/** Count painted pixels on the waveform canvas. */
async function paintedPixels(page: Page) {
  return page.getByTestId("waveform").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
}

/** After an upload: processing turns into ready, waveform draws, play + seek work. */
async function expectWorkingPlayer(page: Page, expectedClock: RegExp) {
  await page.waitForURL(/\/s\/[A-Za-z0-9]{10}$/);
  await expect(page.getByTestId("player")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId("clock")).toHaveText(expectedClock);
  await expect.poll(() => paintedPixels(page)).toBeGreaterThan(500);
  await noHorizontalScroll(page);

  // Play for a moment.
  await page.getByTestId("play").click();
  await expect.poll(() => page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.3);
  await expect(page.getByTestId("play")).toHaveAttribute("aria-label", "Pause");
  await shot(page, "playing");

  // Seek by tapping the middle of the waveform.
  const box = (await page.getByTestId("waveform").boundingBox())!;
  const duration = await page.locator("audio").evaluate((a: HTMLAudioElement) => a.duration);
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
  await expect
    .poll(() => page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(duration * 0.5 - 0.6);
  const after = await page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime);
  expect(after).toBeLessThan(duration * 0.5 + 1.5);
  await page.getByTestId("play").click(); // pause
  await expect(page.getByTestId("play")).toHaveAttribute("aria-label", "Play");
}

test.describe("home", () => {
  test("first screen says what it is and what to tap", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/audio file into a link/i);
    await expect(page.getByText("Choose an audio file")).toBeVisible();
    for (const label of ["Synth chord", "Drum loop", "Arpeggio"]) {
      const b = (await page.getByRole("button", { name: label }).boundingBox())!;
      expect(b.height, `${label} tap target`).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole("heading", { name: "Recent drops" })).toBeVisible();
    await noHorizontalScroll(page);
    await shot(page, "home");
    expect(problems).toEqual([]);
  });
});

test.describe("uploads (real path: encode, upload, queue, waveform)", () => {
  // Playwright's WebKit build for Windows ships without the Web Audio API, so the in-browser
  // encoder cannot run there. Real Safari has it; the Linux CI run covers WebKit fully.
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    const hasWebAudio = await page.evaluate(() => "AudioContext" in window || "webkitAudioContext" in window);
    test.skip(!hasWebAudio, "This browser build has no Web Audio API (Playwright WebKit on Windows)");
  });

  test("real MP3", async ({ page, browser }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.getByTestId("file-input").setInputFiles(fixture("tone-sweep.mp3"));
    await expectWorkingPlayer(page, /\/ 0:0[78]$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("tone-sweep");
    await shot(page, "mp3-ready");

    // The share link works in a brand-new browser context (no shared state).
    const fresh = await browser.newContext();
    const other = await fresh.newPage();
    const otherProblems = watch(other);
    await other.goto(page.url());
    await expect(other.getByTestId("player")).toBeVisible();
    await expect.poll(() => paintedPixels(other)).toBeGreaterThan(500);
    await fresh.close();
    expect([...problems, ...otherProblems]).toEqual([]);
  });

  test("real WAV (stereo 44.1 kHz)", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.getByTestId("file-input").setInputFiles(fixture("chords.wav"));
    await expectWorkingPlayer(page, /\/ 0:06$/);
    expect(problems).toEqual([]);
  });

  test("a 45 s file is trimmed to 30 s in the browser", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.getByTestId("file-input").setInputFiles(fixture("long-45s.wav"));
    await expect(page.getByTestId("player")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("clock")).toHaveText(/\/ 0:30$/);
    expect(problems).toEqual([]);
  });

  test("try a sample: drum loop", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Drum loop" }).click();
    await expectWorkingPlayer(page, /\/ 0:04$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Drum loop (sample)");
    await shot(page, "sample-ready");
    expect(problems).toEqual([]);
  });

  test("a non-audio file shows a clear error", async ({ page }) => {
    const problems = watch(page, [/decod|EncodingError|Unable to decode/i]);
    await page.goto("/");
    await page.getByTestId("file-input").setInputFiles(fixture("not-audio.mp3"));
    await expect(page.getByTestId("upload-status")).toHaveText(/couldn't be read as audio/i);
    await expect(page).toHaveURL(/\/$/);
    await shot(page, "not-audio-error");
    expect(problems).toEqual([]);
  });
});

test.describe("share page in every browser", () => {
  test("WAV uploaded straight to the API plays, draws and seeks", async ({ page, request }) => {
    const res = await request.post(`/api/drops?title=${encodeURIComponent("Chords via API")}`, {
      data: readFileSync(fixture("chords.wav")),
      headers: { "Content-Type": "audio/wav" },
    });
    expect(res.status()).toBe(201);
    const { id } = await res.json();
    const problems = watch(page);
    await page.goto(`/s/${id}`);
    await expectWorkingPlayer(page, /\/ 0:06$/);
    await shot(page, "share-page");
    expect(problems).toEqual([]);
  });
});

test.describe("server limits and failure path", () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "chromium-1280", "API checks run once");
  });

  test("API rejects files over 2 MB", async ({ request }) => {
    const res = await request.post("/api/drops?title=too-big", { data: readFileSync(fixture("too-big-api.wav")), headers: { "Content-Type": "audio/wav" } });
    expect(res.status()).toBe(413);
    expect((await res.json()).error).toMatch(/2 MB/);
  });

  test("API rejects non-WAV bodies", async ({ request }) => {
    const res = await request.post("/api/drops", { data: readFileSync(fixture("not-audio.mp3")), headers: { "Content-Type": "audio/wav" } });
    expect(res.status()).toBe(415);
  });

  test("a clip over 30 s that skips the browser fails in the queue job with a clear message", async ({ page, request }) => {
    const res = await request.post("/api/drops?title=too-long", { data: readFileSync(fixture("too-long-api.wav")), headers: { "Content-Type": "audio/wav" } });
    expect(res.status()).toBe(201);
    const { id } = await res.json();
    const problems = watch(page);
    await page.goto(`/s/${id}`);
    await expect(page.getByTestId("failed")).toContainText("The clip is 40.0 s long. The limit is 30 s.", { timeout: 45_000 });
    await shot(page, "failed-job");
    expect(problems).toEqual([]);
  });

  test("audio supports Range requests (needed by iOS Safari)", async ({ request }) => {
    const list = await (await request.get("/api/drops")).json();
    expect(list.drops.length).toBeGreaterThan(0);
    const id = list.drops[0].id;
    const res = await request.get(`/api/drops/${id}/audio`, { headers: { Range: "bytes=0-99" } });
    expect(res.status()).toBe(206);
    expect(res.headers()["content-range"]).toMatch(/^bytes 0-99\/\d+$/);
    expect((await res.body()).length).toBe(100);
  });

  test("unknown link shows not found", async ({ page }) => {
    const problems = watch(page, [/404/]);
    await page.goto("/s/AAAAAAAAAA");
    await expect(page.getByRole("heading", { name: "Drop not found" })).toBeVisible();
    expect(problems).toEqual([]);
  });
});
