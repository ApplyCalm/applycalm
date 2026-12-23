// A PDF that PDF.js never finishes: a worker of the page reads it and ends after a time, so the
// message box and the preview go on (locked-pdf.ts, pdf-open.ts). The development app serves each
// worker from Vite, where the test can hold it.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Page } from "playwright-core";
import { createServer } from "vite";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownWhen,
  startDevApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { sendButton, WORDS } from "./composer-picture-steps.ts";
import { FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import type { Say } from "./messages.ts";
import { holdWorker } from "./photo-tile.ts";
import { pick, refusal } from "./picture-steps.ts";

const neverInFront = watchFront();
const desktop = join(import.meta.dirname, "../..");
const fixtures = join(desktop, "../../packages/resume-engine/tests/fixtures");
const pdf = (name: string, fixture: string) => ({
  name,
  type: "application/pdf",
  bytes: [...readFileSync(join(fixtures, fixture))],
});
// The time a PDF gets, as the main process gives a document (pdf-time.ts).
const PDF_MS = 15_000;
const forms = await startFormServer();
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const server = await createServer({
  configFile: join(desktop, "vite.config.ts"),
  root: join(desktop, "src", "renderer"),
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "warn",
});
before(async () => {
  await server.listen();
}, LIMIT);
after(async () => {
  await Promise.all([forms.close(), server.close()]);
}, LIMIT);

/** The development app at a message box that takes files, with the page's clock in the test's hands. */
async function atBox(name: string, say: Say) {
  const address = server.resolvedUrls?.local[0];
  assert.ok(address);
  const data = freshFolder(name);
  const dev = freshFolder(`${name} Dev`);
  const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];
  writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns }));
  writeFileSync(
    join(dev, "settings.json"),
    JSON.stringify({ language: "en", appearance: "light" }),
  );
  const app = await startDevApp(data, new URL(address).origin);
  try {
    const { page } = app;
    await shown(page.locator("[data-screen]"), { timeout: STEP_MS });
    await importCvs(page);
    await toFitCard(page, say, { link, form });
    await page.clock.install();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}

const workersLeft = (page: Page) => page.workers().map((worker) => worker.url());

/** Waits until the preview's workers ended, which a closing preview gives a moment. */
const workersEnd = (page: Page) =>
  Promise.all(page.workers().map((worker) => worker.waitForEvent("close", { timeout: STEP_MS })));

/** Shows the page as hidden or in sight, as Chromium says it of a window the person put away. */
const sees = (page: Page, seen: "hidden" | "visible") =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
    document.dispatchEvent(new Event("visibilitychange"));
  }, seen);

/** Lets the page paint no frame, as in a hidden window, until the function it gives is called. */
const holdFrames = (page: Page) =>
  page.evaluateHandle(() => {
    const paints = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    return () => {
      window.requestAnimationFrame = paints;
    };
  });

/** The fonts PDF.js added to the page, which it names itself. */
const pdfFonts = (page: Page) =>
  page.evaluate(() => [...document.fonts].filter(({ family }) => /^"?g_d/u.test(family)).length);

/** Attaches the made-up CV and gives the button that opens its preview, and the preview. */
async function attached(page: Page, say: Say) {
  const name = "portfolio.pdf";
  await pick(page, [pdf(name, "cv.pdf")]);
  const opener = page.getByRole("button", { name: say("composer.previewPicture", { name }) });
  await shown(opener, { timeout: STEP_MS });
  return { opener, dialog: page.getByRole("dialog", { name }) };
}

void test(
  "a PDF whose lock cannot be told in time is refused, and Send works again",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await atBox("pdf-lock-stuck", say);
    const release = Promise.withResolvers<void>();
    try {
      const { page } = app;
      const started = await holdWorker(page, release.promise, /pdf-lock-worker/u);
      await page.locator("#composer").fill(WORDS.en);
      await pick(page, [pdf("certificate.pdf", "locked.pdf")]);
      await started();
      assert.equal(await sendButton(page, say).isDisabled(), true);
      await page.clock.fastForward(PDF_MS);
      await refusal(page, say("composer.refused.unreadable", { name: "certificate.pdf" }));
      assert.equal(await sendButton(page, say).isEnabled(), true);
      assert.deepEqual(workersLeft(page), []);
    } finally {
      release.resolve();
      await app.close();
    }
  },
);

void test("a preview that never opens its PDF says so and ends its workers", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await atBox("pdf-preview-stuck", say);
  const release = Promise.withResolvers<void>();
  try {
    const { page } = app;
    const { opener, dialog } = await attached(page, say);
    const started = await holdWorker(page, release.promise, /pdf-reader/u);
    await opener.click();
    await started();
    await shown(dialog);
    await page.clock.fastForward(PDF_MS);
    await shown(dialog.getByText(say("pdf.failed"), { exact: true }), { timeout: STEP_MS });
    await shownWhen(page, () => document.querySelector("[data-pdf][data-state=open]") === null);
    await workersEnd(page);
    assert.deepEqual(workersLeft(page), []);
  } finally {
    release.resolve();
    await app.close();
  }
});

void test("a closed preview leaves none of its fonts in the page", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await atBox("pdf-preview-fonts", say);
  try {
    const { page } = app;
    const { opener, dialog } = await attached(page, say);
    await opener.click();
    await shown(dialog.locator("[data-pdf-text][data-drawn]").first(), { timeout: STEP_MS });
    assert.ok((await pdfFonts(page)) > 0, "The PDF added no font to look for");
    const ending = workersEnd(page);
    await dialog.getByRole("button", { name: say("pdf.close") }).click();
    await ending;
    assert.equal(await pdfFonts(page), 0);
    assert.deepEqual(workersLeft(page), []);
  } finally {
    await app.close();
  }
});

void test("the time a page takes to draw stops while the window is hidden", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await atBox("pdf-preview-hidden", say);
  const release = Promise.withResolvers<void>();
  try {
    const { page } = app;
    const { opener, dialog } = await attached(page, say);
    const started = await holdWorker(page, release.promise, /pdf-reader/u);
    await opener.click();
    await started();
    await shown(dialog);
    const frames = await holdFrames(page);
    release.resolve();
    const open = dialog.locator("[data-pdf][data-state=open]");
    const words = open.locator("[data-pdf-text]").first();
    await shown(words, { state: "attached", timeout: STEP_MS });
    await page.clock.fastForward(PDF_MS / 3);
    await sees(page, "hidden");
    await page.clock.fastForward(4 * PDF_MS);
    await sees(page, "visible");
    await page.clock.fastForward(PDF_MS / 3);
    assert.equal(await open.count(), 1);
    await page.clock.fastForward(PDF_MS / 3);
    await frames.evaluate((giveBack) => giveBack());
    await shown(dialog.getByText(say("pdf.failed"), { exact: true }), { timeout: STEP_MS });
  } finally {
    release.resolve();
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
