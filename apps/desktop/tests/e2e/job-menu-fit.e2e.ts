// The sidebar's row menu in the lowest window, docked and over the panes: every choice in sight from
// any row, and a list of snooze days that fades where it hides some. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { addSearch } from "@applycalm/core/searches";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const JOBS = 14;

async function seed(folder: string) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const jobs = Array.from({ length: JOBS }, (_, index) =>
    addApplication({
      company: "Orchard Lane",
      roleTitle: `Garden Planner ${index + 1}`,
      location: null,
      sourceUrl: `http://127.0.0.1:1/planner-${index + 1}`,
      status: "in_progress",
    }),
  );
  // A job search gives each row's menu one choice more, which makes it the longest there is.
  const all = Effect.andThen(addSearch("Greenhouses"), Effect.all(jobs));
  await Effect.runPromise(Effect.provide(all, storageLayer(workspace)));
}

/** The rows a person sees, as a narrow page keeps the docked sidebar too, out of sight. */
const rows = (page: Page) =>
  page.locator("[data-part=sidebar] nav[aria-labelledby] li:has(> a)").filter({ visible: true });
const option = (page: Page, label: string) =>
  page.getByRole("dialog").getByRole("option", { name: label, exact: true });

/** Whether a press on the middle of the choice lands on it, as nothing cuts or covers it. */
const pressable = (choice: Locator) =>
  choice.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
const colour = (choice: Locator) => choice.evaluate((element) => getComputedStyle(element).color);

async function deleteInSight(page: Page, say: Say) {
  for (const place of [0, JOBS / 2, JOBS - 1]) {
    await rows(page).nth(place).getByRole("link").click({ button: "right" });
    const choice = option(page, say("commands.deleteAsk"));
    await shown(choice);
    assert.ok(await pressable(choice), `Delete is cut in the menu of row ${place + 1}`);
    const list = page.getByRole("dialog").getByRole("listbox");
    const scrolls = await list.evaluate((one) => one.scrollHeight > one.clientHeight);
    assert.ok(!scrolls, `The menu of row ${place + 1} hides some of its choices`);
    assert.notEqual(await colour(choice), await colour(option(page, say("commands.archive"))));
    await page.keyboard.press("Escape");
    await shown(page.getByRole("dialog"), { state: "hidden" });
  }
}

async function snoozeDays(page: Page, say: Say) {
  const row = rows(page).last();
  const role = await row.locator("[data-role]").textContent();
  await row.getByRole("link").click({ button: "right" });
  await option(page, say("record.snooze")).click();
  const list = page.getByRole("dialog").getByRole("listbox");
  const tomorrow = page
    .getByRole("dialog")
    .getByRole("option", { name: say("record.snoozeTomorrow") });
  await shown(tomorrow);
  const edges = () =>
    list.evaluate((element) => ({
      faded: getComputedStyle(element).maskImage !== "none",
      above: element.style.getPropertyValue("--above"),
      below: element.style.getPropertyValue("--below"),
    }));
  const first = await edges();
  assert.ok(first.faded && first.above === "0px" && first.below !== "0px");
  await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await shownWhen(
    page,
    () => {
      const days = document.querySelector<HTMLElement>("[role=dialog] [role=listbox]");
      return days !== null && Number.parseFloat(days.style.getPropertyValue("--below")) < 1;
    },
    {},
  );
  assert.notEqual((await edges()).above, "0px");
  const day = await tomorrow.locator("bdi").last().textContent();
  assert.ok(day && role);
  await tomorrow.click();
  // The row then says the day it comes back, beside its clock. A focused row hides its time.
  const snoozed = rows(page).filter({ has: page.getByText(role, { exact: true }) });
  await page.locator("[data-part=sidebar]").getByRole("searchbox").focus();
  await shown(snoozed.locator("svg.lucide-clock"));
  await shown(snoozed.getByText(day, { exact: true }));
}

for (const [language, width] of [
  ["en", 1280],
  ["ar", 1280],
  // The smallest window shows the sidebar only over the panes.
  ["en", 960],
  ["ar", 960],
] as const)
  void test(`the row menu fits a window of ${width} by 640 px in ${language}`, LIMIT, async () => {
    const folder = freshFolder(`job-menu-fit-${language}-${width}`);
    await seed(folder);
    const say = messagesOf(language);
    const appearance = language === "en" ? "light" : "dark";
    const app = await startApp(folder, { language, appearance });
    try {
      await setPageSize(app.page, { width, height: 640 });
      if (width === 960) await app.page.locator("[data-part=sidebar-button]").click();
      await shown(rows(app.page).nth(JOBS - 1), { state: "attached" });
      await deleteInSight(app.page, say);
      await snoozeDays(app.page, say);
    } finally {
      await app.close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
