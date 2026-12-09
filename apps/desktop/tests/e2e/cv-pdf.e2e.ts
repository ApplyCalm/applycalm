// The CV an application saved, opened as its PDF from the record, in T3 Code's viewer
// (browser-panels.md rows 302 to 304): its pages with a step each way, the zoom, and find, in
// English and Arabic, under the page's own content policy, which the viewer must not break.
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { printed } from "./print-run.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
// The viewer's pictures, kept in apps/desktop/dist/e2e/cv-pdf for the owner.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "cv-pdf");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** Goes from the job link to the record of the application, marked as applied. */
async function toRecord(page: Page, say: Say): Promise<Locator> {
  await toFill(page, say, FORM);
  const card = page.locator("article").filter({ hasText: say("question.title") });
  await card.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
  await card.getByRole("button", { name: say("question.send") }).click({ timeout: STEP_MS });
  await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
    timeout: STEP_MS,
  });
  await untilEnded(page, "ended");
  await page
    .locator("header")
    .getByRole("button", { name: say("workspace.markApplied") })
    .click();
  const record = page.locator('section[data-part="record"]');
  await shown(record, { timeout: STEP_MS });
  return record;
}

/** The saved resume.pdf of the one application the app holds. */
function savedPdfOf(userData: string): string {
  const root = join(userData, "workspace", "applications");
  const [dir] = readdirSync(root);
  if (dir === undefined) throw new Error("The workspace holds no application folder");
  return join(root, dir, "resume.pdf");
}

/** Counts each break of the page's content policy from now on, and gives a reader of them. */
async function watchPolicy(page: Page): Promise<() => Promise<unknown>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { policyBreaks: seen });
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return () => page.evaluate(() => Reflect.get(window, "policyBreaks"));
}

/** Opens the PDF from the record, and waits until each of its `pages` is drawn with its text. */
async function openPdf(page: Page, record: Locator, say: Say, pages: number): Promise<Locator> {
  await record.getByRole("button", { name: say("record.openCvPdf") }).click({ timeout: STEP_MS });
  const viewer = page.getByRole("dialog").locator('[data-pdf][data-state="open"]');
  await shown(viewer, { timeout: STEP_MS });
  assert.equal(await viewer.locator("[data-page]").count(), pages);
  await shownWhen(
    page,
    ({ pages: count }) => document.querySelectorAll("[data-pdf-text][data-drawn]").length === count,
    { pages },
    { timeout: STEP_MS },
  );
  return viewer;
}

/** Waits until the viewer says it is on the page `want` says. */
const onPage = (page: Page, want: string) =>
  shownWhen(
    page,
    ({ want: text }) => document.querySelector('[data-part="pdf-page"]')?.textContent === text,
    { want },
    { timeout: STEP_MS },
  );

/** Waits until find's count says `want`. */
const counted = (page: Page, want: string) =>
  shownWhen(
    page,
    ({ want: text }) =>
      document.querySelector('[data-part="pdf-find-count"]')?.textContent === text,
    { want },
    { timeout: STEP_MS },
  );

/** The region's inner width, and the width of the first page in it. */
const widths = (viewer: Locator) =>
  viewer.evaluate((root) => {
    const region = root.querySelector('[role="region"]');
    const first = root.querySelector("[data-page]");
    return { view: region?.clientWidth ?? 0, page: first?.getBoundingClientRect().width ?? 0 };
  });

/** Zoom in makes the pages wider, and Fit width brings them back to the view's width less its gaps. */
async function checkZoom(viewer: Locator, say: Say): Promise<void> {
  const fit = await widths(viewer);
  assert.equal(fit.page, fit.view - 32);
  await viewer.getByRole("button", { name: say("pdf.zoomIn") }).click();
  assert.ok((await widths(viewer)).page > fit.page);
  await viewer.getByRole("button", { name: say("pdf.fitWidth") }).click();
  assert.deepEqual(await widths(viewer), fit);
}

/** Opens find with the shortcut and asks for `words`, which mark the text of page `on`. */
async function find(page: Page, viewer: Locator, words: string, on: number) {
  await viewer.getByRole("region").focus();
  await page.keyboard.press("ControlOrMeta+f");
  const field = page.getByRole("dialog").getByRole("searchbox");
  await shown(field);
  await field.fill(words);
  await shownWhen(
    page,
    ({ on: index }) => document.querySelector(`[data-page="${index}"] [data-match]`) !== null,
    { on },
    { timeout: STEP_MS },
  );
  return field;
}

void test(
  "in English, Open the PDF shows the saved CV page by page, zooms, and finds its words",
  LIMIT,
  async () => {
    const app = await appWith("cv-pdf-en", "en", turnsIn("en", FORM, [ASK_TURN, ANSWERED_TURN]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      const record = await toRecord(page, say);
      // A CV of 14 jobs prints on two pages.
      writeFileSync(savedPdfOf(app.userData), await printed("english"));
      const breaks = await watchPolicy(page);
      const viewer = await openPdf(page, record, say, 2);
      await page.screenshot({ path: join(shots, "en-open.png") });
      await onPage(page, say("pdf.page", { at: "1", of: "2" }));
      await viewer.getByRole("button", { name: say("pdf.next") }).click();
      await onPage(page, say("pdf.page", { at: "2", of: "2" }));
      await viewer.getByRole("button", { name: say("pdf.previous") }).click();
      await onPage(page, say("pdf.page", { at: "1", of: "2" }));
      await checkZoom(viewer, say);
      // Every other job is at Corvid Studio, so both pages hold it.
      const field = await find(page, viewer, "corvid studio", 0);
      await counted(page, say("find.count", { at: "1", of: "2" }));
      await page.getByRole("button", { name: say("pdf.nextMatch") }).click();
      await counted(page, say("find.count", { at: "2", of: "2" }));
      await onPage(page, say("pdf.page", { at: "2", of: "2" }));
      await page.screenshot({ path: join(shots, "en-find.png") });
      // Escape closes find and leaves the PDF open, as in T3 Code.
      await page.keyboard.press("Escape");
      await shown(field, { state: "detached" });
      assert.equal(await viewer.count(), 1);
      await page
        .getByRole("dialog")
        .getByRole("button", { name: say("pdf.close"), exact: true })
        .click();
      await shown(page.getByRole("dialog"), { state: "detached" });
      assert.deepEqual(await breaks(), []);
      // A PDF that is gone says so in the viewer.
      rmSync(savedPdfOf(app.userData));
      await record.getByRole("button", { name: say("record.openCvPdf") }).click();
      const failed = page.getByRole("dialog").locator('[data-pdf][data-state="failed"]');
      await shown(failed, { timeout: STEP_MS });
      assert.equal(await failed.getByRole("alert").innerText(), say("pdf.failed"));
    } finally {
      await app.close();
    }
  },
);

void test(
  "in Arabic, Open the PDF shows an Arabic CV and finds an Arabic word in it",
  LIMIT,
  async () => {
    const app = await appWith("cv-pdf-ar", "ar", turnsIn("ar", FORM, [ASK_TURN, ANSWERED_TURN]));
    const say = messagesOf("ar");
    try {
      const { page } = app;
      const record = await toRecord(page, say);
      writeFileSync(savedPdfOf(app.userData), await printed("arabic"));
      const breaks = await watchPolicy(page);
      const viewer = await openPdf(page, record, say, 1);
      await onPage(page, say("pdf.page", { at: "1", of: "1" }));
      await checkZoom(viewer, say);
      await find(page, viewer, "حداد", 0);
      await counted(page, say("find.count", { at: "1", of: "1" }));
      await page.screenshot({ path: join(shots, "ar-find.png") });
      assert.deepEqual(await breaks(), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
