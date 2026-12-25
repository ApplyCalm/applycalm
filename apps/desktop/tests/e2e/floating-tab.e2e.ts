// The small view of the agent's tab over the app's other pages (T3_FEATURES §7): it comes by itself
// while the agent works, names the application, takes no focus and no click to the page, moves with
// the keys and the pointer, closes, and opens the Workspace. In English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts floating-tab
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, openSettings, type RunningApp, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { JOB, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const FILL = { calls: [read, type("First name *", "Rana")], waits: true };
const shots = join(import.meta.dirname, "../../dist/pictures/floating-preview");
mkdirSync(shots, { recursive: true });

interface Run {
  readonly app: RunningApp;
  readonly say: Say;
  readonly shot: (part: string) => Promise<unknown>;
}

const viewOf = (page: Page) => page.locator("[data-part=floating-tab]");

/** Goes to the page at `hash` of the app, without the browser's own load. */
const goTo = (page: Page, hash: string) =>
  page.evaluate((next) => {
    location.hash = next;
  }, hash);

async function boxOf(view: Locator) {
  const box = await view.boundingBox();
  assert.ok(box, "the view has no place");
  return box;
}

/** The view comes by itself, says whose tab it is, and leaves the keyboard where it was. */
async function comes({ app, say, shot }: Run): Promise<Locator> {
  const { page } = app;
  await goTo(page, "#applications");
  const view = viewOf(page);
  const search = page.getByRole("searchbox", { name: say("applications.searchLabel") });
  await search.focus();
  await shown(view, { timeout: STEP_MS });
  const name = say("floating.label").replace("{{role}}", JOB.role);
  await shown(page.getByRole("region", { name }));
  await shown(view.getByText(JOB.role, { exact: true }));
  await shown(view.getByText(JOB.company, { exact: true }));
  const picture = view.getByRole("img");
  await shown(picture, { timeout: STEP_MS });
  assert.ok(await picture.evaluate((img) => img instanceof HTMLImageElement && img.complete));
  // The tab is taller than the view lets a picture be, and all of it is seen.
  const [inner, frame] = [await boxOf(picture), await boxOf(picture.locator(".."))];
  assert.ok(inner.height <= frame.height, `${inner.height} px are cut to ${frame.height}`);
  assert.ok(await search.evaluate((box) => box === document.activeElement));
  await shot("applications");
  return view;
}

/** A click on the picture reaches no page: the agent keeps the tab and the page hears nothing. */
async function staysPicture({ app }: Run, view: Locator): Promise<void> {
  const tab = tabPage(app, FORM);
  await tab.evaluate(() => {
    for (const kind of ["pointerdown", "mousedown", "click", "keydown", "wheel"])
      addEventListener(
        kind,
        () => document.documentElement.toggleAttribute("data-heard", true),
        true,
      );
  });
  await view.getByRole("img").click();
  await app.page.mouse.wheel(0, 200);
  await app.page.keyboard.press("a");
  assert.equal(
    await tab.evaluate(() => document.documentElement.hasAttribute("data-heard")),
    false,
  );
}

/**
 * It stays off the Workspace, also of another application, where the cards the person answers and
 * the message box would lie under it.
 */
async function leavesTheWorkspace({ app, say }: Run, view: Locator): Promise<void> {
  const { page } = app;
  await goTo(page, "#workspace");
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
  assert.equal(await view.count(), 0, "a new application");
  await send(page, say, `${forms.pageUrl("employer")}?next`);
  const waits = page.locator("[data-part=waits-in-line]");
  await shown(waits, { timeout: STEP_MS });
  assert.equal(await view.count(), 0, "another application");
  await waits.getByRole("button", { name: say("line.remove"), exact: true }).click();
  await shown(waits, { state: "detached" });
  await goTo(page, "#applications");
  await shown(view);
  await shown(view.getByRole("img"), { timeout: STEP_MS });
}

/** The view follows the arrow keys and the pointer, and stays whole in the window. */
async function moves({ app, say }: Run, view: Locator): Promise<void> {
  const { page } = app;
  const grip = view.getByRole("button", { name: say("floating.move") });
  const first = await boxOf(view);
  await grip.press("ArrowUp");
  await grip.press("ArrowLeft");
  const second = await boxOf(view);
  assert.equal(second.y, first.y - 16);
  const step = Math.abs(second.x - first.x);
  assert.ok(step === 16 || step === 0, `one press moved the view by ${step}`);
  const held = await boxOf(grip);
  await page.mouse.move(held.x + 4, held.y + 4);
  await page.mouse.down();
  // Away from the corner it came in, which is on the other side in Arabic.
  const across = held.x > 640 ? -100 : 100;
  await page.mouse.move(held.x + 4 + across, held.y + 4 - 150, { steps: 4 });
  await page.mouse.up();
  const third = await boxOf(view);
  assert.deepEqual([third.x, third.y], [second.x + across, second.y - 150]);
  await grip.press("ArrowRight");
  assert.equal((await boxOf(view)).x, third.x + 16);
  // Far past the window's corner it stops at the edge of its room.
  await page.mouse.move(third.x + 20, third.y + 10);
  await page.mouse.down();
  await page.mouse.move(-500, -500, { steps: 4 });
  await page.mouse.up();
  const last = await boxOf(view);
  assert.ok(last.x >= 0 && last.y >= 0, "the view left the window");
}

/** Close hides it until that application was open again, and Open goes there. */
async function closes({ app, say }: Run, id: string): Promise<void> {
  const { page } = app;
  const view = viewOf(page);
  await view.getByRole("button", { name: say("floating.close") }).click();
  await shown(view, { state: "detached" });
  await goTo(page, "#profile");
  await goTo(page, "#applications");
  await shown(page.getByRole("searchbox", { name: say("applications.searchLabel") }));
  assert.equal(await view.count(), 0);
  await goTo(page, `#workspace/${id}`);
  await shown(browserBar(page).getByText(say("browser.agentDriving")));
  assert.equal(await view.count(), 0, "the Workspace shows the tab itself");
  await goTo(page, "#applications");
  await shown(view);
  await view.getByRole("button", { name: say("floating.open") }).click();
  await shown(browserBar(page).getByText(say("browser.agentDriving")));
  assert.equal(shownId(page), id);
  await shown(view, { state: "detached" });
}

/** With the setting off no view comes, and with it on again one does until the agent stops. */
async function turnsOff({ app, say, shot }: Run, id: string): Promise<void> {
  const { page } = app;
  const choose = async (key: "on" | "off") => {
    await openSettings(page, "browser");
    const row = page.getByRole("radiogroup", { name: say("settings.floatTab.label") });
    await row.getByRole("radio", { name: say(`settings.floatTab.${key}`) }).click();
    await shown(row.getByRole("radio", { name: say(`settings.floatTab.${key}`), checked: true }));
    if (key === "off") await shot("settings");
  };
  await choose("off");
  await goTo(page, "#applications");
  await shown(page.getByRole("searchbox", { name: say("applications.searchLabel") }));
  assert.equal(await viewOf(page).count(), 0);
  await choose("on");
  await goTo(page, "#applications");
  await shown(viewOf(page));
  await page.evaluate((one) => window.applycalm.stopJob(one), id);
  await shown(viewOf(page), { state: "detached", timeout: STEP_MS });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(`the agent's tab floats over the other pages (${language})`, LIMIT, async () => {
    const turns = turnsIn(language, FORM, [FILL]);
    const app = await appWith(`floating-${language}`, language, turns, appearance);
    const shot = (part: string) =>
      app.page.screenshot({ path: join(shots, `${part}-${language}-${appearance}.png`) });
    const run = { app, say: messagesOf(language), shot };
    try {
      await toFill(app.page, run.say, FORM);
      const id = shownId(app.page);
      assert.equal(await viewOf(app.page).count(), 0);
      const view = await comes(run);
      await staysPicture(run, view);
      await leavesTheWorkspace(run, view);
      await moves(run, view);
      await closes(run, id);
      await turnsOff(run, id);
    } finally {
      await app.close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
