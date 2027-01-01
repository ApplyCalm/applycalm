// What the sidebar shows as an answer is late or comes from elsewhere, in the real app: a search that
// takes a while, a name changed on the phone, an empty folder under rows out of view, a drag whose
// release makes its one large move, the focus after a change is tried again, and the agent of a job
// search picked after its reset failed.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts sidebar-late
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { addSearch } from "@applycalm/core/searches";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { THREAD_CHANNELS } from "../../src/shared/threads.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  providerRootOf,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxOf, edge, middle, wide, widthOf } from "./frame-steps.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { FAILS } from "./wake-words.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/sidebar-late");
mkdirSync(shots, { recursive: true });
const LIMITS = join(import.meta.dirname, "limit-main.ts");
/** More than the sidebar has room for at the size below. */
const ROWS = 14;
const SEARCH = "Gardens near Leeds";
const roleOf = (at: number) => `Garden Planner ${at}`;

/** An empty job search, and applications of which the first one has the same number as it. */
async function seed(folder: string, rows: number): Promise<void> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const adding = Effect.gen(function* () {
    yield* addSearch(SEARCH);
    for (let at = 1; at <= rows; at += 1)
      yield* addApplication({
        company: "Orchard Lane",
        roleTitle: roleOf(at),
        location: null,
        sourceUrl: `http://127.0.0.1:1/garden-planner-${at}`,
        status: "in_progress",
      });
  });
  await Effect.runPromise(Effect.provide(adding, storageLayer(workspace)));
}

type Size = Parameters<typeof setPageSize>[1];

const sidebar = (page: Page) => page.locator("[data-part=sidebar-dock] [data-part=sidebar]");
const heading = (page: Page) =>
  sidebar(page)
    .locator("[data-part=folder-heading] button[aria-expanded]")
    .and(page.getByTitle(SEARCH, { exact: true }));

const failsAt = (page: Page, channel: string) =>
  page.evaluate((said) => console.info(said), FAILS + channel);

/** A search whose answer is late says that it runs, and then shows what it found alone. */
async function searchesLate(
  page: Page,
  say: Say,
  folder: string,
  { language, found }: { readonly language: string; readonly found: readonly number[] },
) {
  const field = sidebar(page).getByRole("searchbox", { name: say("frame.searchLabel") });
  await holdsAnswer(page, folder, CHANNELS.searchApplications);
  await field.fill("Planner 3");
  const runs = sidebar(page).getByRole("status").getByText(say("applications.searching"));
  await shown(runs, { timeout: STEP_MS });
  await page.screenshot({ path: join(shots, `${language}-searching.png`) });
  await givesAnswer(page, CHANNELS.searchApplications);
  await shown(sidebar(page).getByRole("link", { name: roleOf(3) }), { timeout: STEP_MS });
  assert.equal(await runs.count(), 0);
  const roles = await sidebar(page).locator("[data-role]").allTextContents();
  assert.deepEqual(roles, found.map(roleOf));
  await field.press("Escape");
  await shown(heading(page));
}

/** The person's name changes with no step on this page, as from their phone, and they come back. */
async function namedElsewhere(page: Page) {
  const named = sidebar(page).getByText("Rana", { exact: true });
  assert.equal(await named.count(), 0);
  await page.evaluate(async () => {
    const none = { headline: "", email: "", phone: "", place: "", notice: "" };
    const lists = { links: [], rightToWork: [], languages: [] };
    const { marks } = await window.applycalm.getProfile();
    const mark = marks.contact;
    await window.applycalm.saveContact({ mark, name: "Rana Example", ...none, ...lists });
    dispatchEvent(new Event("focus"));
  });
  await shown(named, { timeout: STEP_MS });
}

/** Try again gives the focus to the application's own row, though others have its number or address. */
async function triesAgain(page: Page, say: Say, folder: string) {
  const own = sidebar(page).locator('a[href="#workspace/1"]:has([data-role])');
  // The sign of a job search that looks for jobs stands above the applications as such a link, and
  // so does the page Workspace, which leads to the application that was open last.
  await sidebar(page)
    .getByRole("navigation")
    .first()
    .evaluate((pages) => {
      for (const href of ["#find/1", "#workspace/1"]) {
        const link = document.createElement("a");
        link.href = href;
        link.hidden = true;
        link.setAttribute("data-planted", "");
        pages.prepend(link);
      }
    });
  await failsAt(page, THREAD_CHANNELS.renameApplication);
  await own.click({ button: "right" });
  await page.getByRole("option", { name: say("commands.rename"), exact: true }).click();
  const field = page.getByRole("textbox", { name: say("commands.nameField") });
  await field.fill("Rose Planner");
  await field.press("Enter");
  const again = page.getByRole("alert").getByRole("button", { name: say("run.tryAgain") });
  await shown(again, { timeout: STEP_MS });
  await holdsAnswer(page, folder, THREAD_CHANNELS.renameApplication);
  await givesAnswer(page, THREAD_CHANNELS.renameApplication);
  await again.press("Enter");
  await shown(again, { state: "detached", timeout: STEP_MS });
  await shown(own.getByText("Rose Planner"));
  await shown(own.and(page.locator(":focus")));
  await sidebar(page)
    .locator("[data-planted]")
    .evaluateAll((links) => {
      for (const link of links) link.remove();
    });
}

/** Gives the application of `row` the name `name`, which cannot be saved, and finds the notice. */
async function renameFails(page: Page, say: Say, row: Locator, name: string): Promise<Locator> {
  await failsAt(page, THREAD_CHANNELS.renameApplication);
  await row.click({ button: "right" });
  await page.getByRole("option", { name: say("commands.rename"), exact: true }).click();
  const field = page.getByRole("textbox", { name: say("commands.nameField") });
  await field.fill(name);
  await field.press("Enter");
  const dismiss = page.getByRole("alert").getByRole("button", { name: say("errors.dismiss") });
  await shown(dismiss, { timeout: STEP_MS });
  return dismiss;
}

/** Lets a name be saved again, after one that failed. */
async function renamesAgain(page: Page, folder: string) {
  await holdsAnswer(page, folder, THREAD_CHANNELS.renameApplication);
  await givesAnswer(page, THREAD_CHANNELS.renameApplication);
}

/** In a narrow window the row that shows is the one of the sidebar over the panes. */
async function dismissesOver(page: Page, say: Say, folder: string, usual: Size) {
  await setPageSize(page, { width: 620, height: usual.height });
  await page.locator("[data-part=sidebar-button]").click();
  const over = page.locator("[data-overlay]");
  const row = over.locator('a[href="#workspace/2"]:has([data-role])');
  const dismiss = await renameFails(page, say, row, "Lily Planner");
  await dismiss.press("Enter");
  await shown(dismiss, { state: "detached" });
  await shownWhen(
    page,
    () =>
      document.activeElement?.closest("[data-overlay]") !== null &&
      document.activeElement?.getAttribute("href") === "#workspace/2",
  );
  await renamesAgain(page, folder);
  await page.keyboard.press("Escape");
  await shown(over, { state: "detached" });
  await setPageSize(page, usual);
  await shown(heading(page));
}

/** A notice that goes gives the focus to a row that shows, not to one a folded group hides. */
async function dismissesFolded(page: Page, say: Say, folder: string) {
  await page.evaluate(async () => {
    location.hash = "#workspace/3";
    await window.applycalm.setSettled({ application: "4", settled: true });
  });
  const group = sidebar(page).locator("[data-part=settled]");
  const fold = group.locator("button[aria-expanded]").first();
  await shown(fold, { timeout: STEP_MS });
  if ((await fold.getAttribute("aria-expanded")) === "false") await fold.click();
  const dismiss = await renameFails(page, say, group.locator('a[href$="/4"]'), "Tulip Planner");
  await fold.click();
  await shown(group.and(page.locator(":has([aria-expanded=false])")));
  await dismiss.press("Enter");
  await shown(dismiss, { state: "detached" });
  await shownWhen(page, () => document.activeElement?.ariaCurrent === "page");
  await renamesAgain(page, folder);
  await page.evaluate(() => window.applycalm.setSettled({ application: "4", settled: false }));
  await shown(group, { state: "detached" });
}

/**
 * Waits until the page has drawn each answer given so far. Answers come in the order they are
 * given, and the page draws the one before in this frame.
 */
async function drawsAnswers(page: Page, folder: string) {
  await holdsAnswer(page, folder, "nothing-asks-this");
  await page.evaluate(() => window.applycalm.getSettings());
  await page.evaluate(() => new Promise(requestAnimationFrame));
}

/** An undo that finds a later change in its place is not told as done. */
async function undoneTooLate(page: Page, say: Say, folder: string) {
  await sidebar(page).locator('a[href="#workspace/2"]').click({ button: "right" });
  await page.getByRole("option", { name: say("commands.archive"), exact: true }).click();
  const asks = page.getByRole("alertdialog");
  await asks.getByRole("button", { name: say("commands.archive"), exact: true }).click();
  const undo = sidebar(page).locator("[data-part=undo]").getByRole("button");
  await shown(undo, { timeout: STEP_MS });
  await holdsAnswer(page, folder, THREAD_CHANNELS.undoArchive, false);
  await undo.click();
  await shown(undo, { state: "detached" });
  await givesAnswer(page, THREAD_CHANNELS.undoArchive);
  await drawsAnswers(page, folder);
  const said = page.locator("[data-part=undo-said]").getByText(say("undo.done"));
  assert.equal(await said.count(), 0);
}

/** Whether `field` leaves the Enter that ends a word of an input method, which can have its code alone. */
const leaves = (field: Locator) =>
  field.evaluate((one) => {
    const how = { key: "Enter", keyCode: 229, bubbles: true, cancelable: true };
    return one.dispatchEvent(new KeyboardEvent("keydown", how));
  });

/** Such an Enter sends and saves nothing. */
async function keepsWords(page: Page, say: Say) {
  await page.evaluate(() => {
    location.hash = "#find";
  });
  const wish = page.locator("textarea[aria-labelledby=find-ask]");
  await wish.fill("Gardens", { timeout: STEP_MS });
  assert.ok(await leaves(wish), "Find jobs took the Enter");
  await openSettings(page, "advanced");
  const address = page.getByRole("textbox", { name: say("settings.traces.address"), exact: true });
  await shown(address, { timeout: STEP_MS });
  assert.ok(await leaves(address), "a field of Settings took the Enter");
}

/** The line of an empty folder under a full list is known to be out of view, so the edge fades. */
async function opensEmpty(page: Page) {
  const list = sidebar(page).locator(".working-list");
  await page.evaluate(async (many) => {
    for (let at = 1; at <= many; at += 1)
      await window.applycalm.setPinned({ application: String(at), pinned: true });
  }, ROWS);
  const folder = heading(page);
  await shown(sidebar(page).locator("[data-part=folder]").nth(1), { state: "detached" });
  await folder.click();
  await shown(folder.and(page.locator("[aria-expanded=false]")));
  const below = () =>
    list.evaluate((one) => {
      const measured = Number.parseFloat(one.style.getPropertyValue("--below"));
      return { measured, real: one.scrollHeight - one.clientHeight - one.scrollTop };
    });
  await list.evaluate((one) => {
    one.scrollTop = one.scrollHeight;
  });
  await shownWhen(
    page,
    () =>
      document.querySelector<HTMLElement>(".working-list")?.style.getPropertyValue("--below") ===
      "0px",
  );
  await folder.click();
  await shown(folder.and(page.locator("[aria-expanded=true]")));
  const { measured, real } = await below();
  assert.ok(real > 0, "the folder's line lies in view");
  assert.equal(measured, real);
}

/** The edge follows a drag whose first move past a click's tremble comes with the release. */
async function letsGoFar(page: Page) {
  const before = await widthOf(sidebar(page));
  const at = await middle(edge(page));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await edge(page).dispatchEvent("pointerup", {
    pointerId: 1,
    clientX: at.x + 40,
    clientY: at.y,
    button: 0,
    bubbles: true,
  });
  await page.mouse.up();
  await wide(page, "sidebar-dock", before + 40);
  assert.equal((await boxOf(sidebar(page))).w, before + 40);
}

void test(
  "the sidebar tells what is late and follows what came from elsewhere",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("sidebar-late");
    await seed(folder, ROWS);
    const app = await startApp(folder, { language: "en", appearance: "light" }, { main: LIMITS });
    const { page } = app;
    try {
      const usual = { width: 1280, height: 640 };
      await setPageSize(page, usual);
      await shown(heading(page), { timeout: STEP_MS });
      await searchesLate(page, say, folder, { language: "en", found: [13, 3] });
      await namedElsewhere(page);
      await triesAgain(page, say, folder);
      await dismissesFolded(page, say, folder);
      await dismissesOver(page, say, folder, usual);
      await opensEmpty(page);
      await letsGoFar(page);
      await undoneTooLate(page, say, folder);
      await keepsWords(page, say);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in Arabic, a pick for a job search takes away that its reset failed",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const folder = freshFolder("sidebar-late-ar");
    const bin = join(providerRootOf(folder), "bin");
    mkdirSync(bin, { recursive: true });
    plantCli(bin, "claude");
    await seed(folder, 3);
    const app = await startApp(folder, { language: "ar", appearance: "dark" }, { main: LIMITS });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 768 });
      await shown(heading(page), { timeout: STEP_MS });
      await searchesLate(page, say, folder, { language: "ar", found: [3] });
      await failsAt(page, CHANNELS.dropSearchAgent);
      await heading(page).click({ button: "right" });
      await page.getByRole("option", { name: say("searches.agent"), exact: true }).click();
      const dialog = page.getByRole("dialog", { name: say("searches.agentTitle"), exact: true });
      const picker = dialog.locator("[data-part=agent-picker]");
      const popup = page.locator("[data-part=agent-popup]");
      const picks = async (row: Locator, shows: Locator) => {
        await picker.click();
        await row.first().click();
        await shown(shows);
        await page.keyboard.press("Escape");
        await shown(popup, { state: "hidden" });
      };
      const rows = popup.getByRole("option");
      const first = { hasText: "Opus" };
      const other = { hasNotText: "Opus" };
      await picks(rows.filter(first), picker.filter(first));
      await dialog.getByRole("button", { name: say("searches.agentReset"), exact: true }).click();
      const failed = dialog.getByRole("alert");
      await shown(failed, { timeout: STEP_MS });
      await picks(rows.filter(other), picker.filter(other));
      await shown(failed, { state: "detached" });

      // A pick that ends after a later reset failed says nothing of that reset.
      await holdsAnswer(page, folder, CHANNELS.pickSearchAgent, true);
      await picker.click();
      await rows.filter(first).first().click();
      await page.keyboard.press("Escape");
      await shown(popup, { state: "hidden" });
      await dialog.getByRole("button", { name: say("searches.agentReset"), exact: true }).click();
      await shown(failed, { timeout: STEP_MS });
      await givesAnswer(page, CHANNELS.pickSearchAgent);
      await drawsAnswers(page, folder);
      await shown(failed);
    } finally {
      await app.close();
    }
  },
);
