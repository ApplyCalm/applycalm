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
import { within } from "./waits.ts";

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

/**
 * Counts each break of the page's content policy from now on, and gives a reader of them. A style
 * the policy refuses is added first, and its break must be seen, so the watch is known to work.
 */
async function watchPolicy(page: Page): Promise<() => Promise<unknown>> {
  const refused = page.evaluate(
    () =>
      new Promise<string>((done) => {
        const seen: string[] = [];
        Object.assign(window, { policyBreaks: seen });
        const style = document.createElement("style");
        document.addEventListener("securitypolicyviolation", (event) => {
          if (event.target === style) {
            style.remove();
            done(event.effectiveDirective);
            return;
          }
          seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
        });
        style.textContent = "body { outline: none; }";
        document.head.append(style);
      }),
  );
  const control = await within(refused, "The page's policy refused no style");
  assert.equal(control, "style-src-elem");
  return () => page.evaluate(() => Reflect.get(window, "policyBreaks"));
}

/** Waits until page `index`'s picture holds ink, so a page drawn blank fails. */
const inked = (page: Page, index: number) =>
  shownWhen(
    page,
    ({ index: at }) => {
      const canvas = document.querySelector<HTMLCanvasElement>(`[data-page="${at}"] canvas`);
      const data = canvas?.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
      if (data === undefined) return false;
      let ink = 0;
      for (let pixel = 0; pixel < data.length; pixel += 4)
        if ((data[pixel] ?? 255) < 128 && (data[pixel + 3] ?? 0) > 0) ink++;
      return ink > 500;
    },
    { index },
    { timeout: STEP_MS },
  );

/** Records each promise the page let fail with no one to hear it, for the test to read. */
async function watchRejections(page: Page): Promise<() => Promise<unknown>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { rejections: seen });
    window.addEventListener("unhandledrejection", (event) => seen.push(String(event.reason)));
  });
  return () => page.evaluate(() => Reflect.get(window, "rejections"));
}

/**
 * Zooms in and out 40 times, each step a few more promise turns after the last, so some step
 * lands while a page waits on its text and cancels that page's drawing there.
 */
async function zoomQuickly(page: Page, viewer: Locator, say: Say): Promise<void> {
  const names = [say("pdf.zoomIn"), say("pdf.zoomOut")];
  await page.evaluate(
    async ({ names: [zoomIn, zoomOut] }) => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-pdf] button")];
      const [into, out] = [zoomIn, zoomOut].map((name) =>
        buttons.find((each) => each.getAttribute("aria-label") === name),
      );
      if (into === undefined || out === undefined) throw new Error("The viewer has no zoom.");
      for (let step = 0; step < 40; step++) {
        (step % 2 === 0 ? into : out).click();
        for (let turn = 0; turn < step; turn++) await Promise.resolve();
      }
    },
    { names },
  );
  await viewer.getByRole("button", { name: say("pdf.fitWidth") }).click();
  await inked(page, 0);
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
  for (let index = 0; index < pages; index++) await inked(page, index);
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
  // Once zoomed, the button shows the zoom, and its name starts with what it shows.
  const button = viewer.getByRole("button", { name: say("pdf.fitWidth") });
  const [shows, name] = [await button.innerText(), await button.getAttribute("aria-label")];
  assert.match(shows, /[%٪]/);
  assert.equal(name, say("pdf.zoomed", { percent: shows }));
  await button.click();
  assert.deepEqual(await widths(viewer), fit);
}

/** Opens find with the shortcut, wherever in the dialog the focus is, and asks for `words`. */
async function find(page: Page, words: string): Promise<Locator> {
  await page.keyboard.press("ControlOrMeta+f");
  const field = page.getByRole("dialog").getByRole("searchbox");
  await shown(field);
  await field.fill(words);
  return field;
}

/** Waits until page `on` marks text, and gives the text its marks hold, joined and lowercased. */
async function marked(page: Page, on: number): Promise<string> {
  await shownWhen(
    page,
    ({ on: index }) => document.querySelector(`[data-page="${index}"] [data-match]`) !== null,
    { on },
    { timeout: STEP_MS },
  );
  return page.evaluate(
    ({ on: index }) =>
      Array.from(
        document.querySelectorAll(`[data-page="${index}"] [data-match]`),
        (mark) => mark.textContent ?? "",
      )
        .join("")
        .toLowerCase(),
    { on },
  );
}

/** Waits until page `on`'s marks hold `text`, joined in the page's order and lowercased. */
async function markedAs(page: Page, on: number, text: string): Promise<void> {
  await shownWhen(
    page,
    ({ on: index, text: want }) =>
      Array.from(
        document.querySelectorAll(`[data-page="${index}"] [data-match]`),
        (mark) => mark.textContent ?? "",
      )
        .join("")
        .toLowerCase() === want,
    { on, text },
    { timeout: STEP_MS },
  );
}

/** Zooms out to 25%, where Zoom out turns off. */
async function zoomedOut(viewer: Locator, say: Say): Promise<void> {
  const out = viewer.getByRole("button", { name: say("pdf.zoomOut") });
  while (await out.isEnabled()) await out.click();
}

/** Whether the region of pages has the focus. */
const pagesFocused = (viewer: Locator) =>
  viewer.getByRole("region").evaluate((region) => region === document.activeElement);

/** Steps through the two pages of the English CV, at Fit width and at 25%, and back to page 1. */
async function stepPages(page: Page, viewer: Locator, say: Say): Promise<void> {
  const [first, second] = ["1", "2"].map((at) => say("pdf.page", { at, of: "2" }));
  await onPage(page, first ?? "");
  await viewer.getByRole("button", { name: say("pdf.next") }).click();
  await onPage(page, second ?? "");
  // Next page is now off, so the focus went to the pages, as in T3 Code.
  assert.equal(await pagesFocused(viewer), true);
  await viewer.getByRole("button", { name: say("pdf.previous") }).click();
  await onPage(page, first ?? "");
  await checkZoom(viewer, say);
  // At 25% both pages stand in the view, and Next page still brings the second to the top.
  await zoomedOut(viewer, say);
  await viewer.getByRole("button", { name: say("pdf.next") }).click();
  await onPage(page, second ?? "");
  await page.screenshot({ path: join(shots, "en-small.png") });
  await viewer.getByRole("button", { name: say("pdf.fitWidth") }).click();
  await viewer.getByRole("button", { name: say("pdf.previous") }).click();
  await onPage(page, first ?? "");
}

/** Finds a phrase on page 2 alone, then one on both pages, and steps to its second page. */
async function findWords(page: Page, say: Say): Promise<Locator> {
  const pageOf = (at: string) => say("pdf.page", { at, of: "2" });
  // "University of Leeds" is on the second page alone, so find goes there from the first.
  const field = await find(page, "university of leeds");
  assert.ok((await marked(page, 1)).includes("university of leeds"));
  await counted(page, say("find.count", { at: "1", of: "1" }));
  await onPage(page, pageOf("2"));
  // Every other job is at Corvid Studio, so both pages hold it, and find goes back to the first.
  await field.fill("corvid studio");
  assert.ok((await marked(page, 0)).includes("corvid studio"));
  await counted(page, say("find.count", { at: "1", of: "2" }));
  await onPage(page, pageOf("1"));
  await page.getByRole("button", { name: say("pdf.nextMatch") }).click();
  await counted(page, say("find.count", { at: "2", of: "2" }));
  await onPage(page, pageOf("2"));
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
      const breaks = await watchPolicy(page);
      const rejections = await watchRejections(page);
      const dialog = page.getByRole("dialog");
      // The PDF the application saved opens as it is, and Escape with find closed shuts it.
      await openPdf(page, record, say, 1);
      await page.screenshot({ path: join(shots, "en-saved.png") });
      await page.keyboard.press("Escape");
      await shown(dialog, { state: "detached" });
      // A CV of 14 jobs prints on two pages.
      writeFileSync(savedPdfOf(app.userData), await printed("english"));
      const viewer = await openPdf(page, record, say, 2);
      await page.screenshot({ path: join(shots, "en-open.png") });
      await stepPages(page, viewer, say);
      // A drawing cancelled at any point of its way lets no promise fail unheard.
      await zoomQuickly(page, viewer, say);
      assert.deepEqual(await rejections(), []);
      const field = await findWords(page, say);
      await page.screenshot({ path: join(shots, "en-find.png") });
      // Escape closes find and leaves the PDF open, wherever in the dialog the focus is.
      const close = dialog.getByRole("button", { name: say("pdf.close"), exact: true });
      await close.focus();
      await page.keyboard.press("Escape");
      await shown(field, { state: "detached" });
      assert.equal(await viewer.count(), 1);
      await find(page, "corvid");
      await dialog.getByRole("button", { name: say("find.close") }).click();
      await shown(field, { state: "detached" });
      await close.click();
      await shown(dialog, { state: "detached" });
      assert.deepEqual(await breaks(), []);
      // A PDF that is gone says so in the viewer.
      rmSync(savedPdfOf(app.userData));
      await record.getByRole("button", { name: say("record.openCvPdf") }).click();
      const failed = dialog.locator('[data-pdf][data-state="failed"]');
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
      const field = await find(page, "حداد");
      await marked(page, 0);
      await counted(page, say("find.count", { at: "1", of: "1" }));
      await page.screenshot({ path: join(shots, "ar-find.png") });
      // The email and the phone sit apart in the Arabic line, and find reads them in the CV's order.
      await field.fill("maya@example.com +44");
      await markedAs(page, 0, "maya@example.com+44 7700 900481");
      await counted(page, say("find.count", { at: "1", of: "1" }));
      assert.deepEqual(await breaks(), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
