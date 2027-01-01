// The person's mouse and keys on the live page of their other computer, for the end-to-end tests.
// Each press is one of this app's window, and the page it reaches is the other app's. Made-up data.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { FrameLocator, Locator, Page } from "playwright-core";
import { type RunningApp, shown, STEP_MS } from "./app.ts";
import { type Both, inside, part } from "./other-computer-steps.ts";
import { press } from "./phone-steps.ts";
import { until } from "./until.ts";

export const stage = (page: Page) => page.locator("[data-part=other-page]");
/** The row over the page, which says who has it or what became of a click. */
export const line = (page: Page) => page.locator("[data-part=page-line]");

const shots = join(import.meta.dirname, "../../dist/other-live");
mkdirSync(shots, { recursive: true });
/** Keeps a picture of the window for whoever reads this run. */
export const keep = (page: Page, name: string) =>
  page.screenshot({ path: join(shots, `${name}.png`) });

/** Waits until a picture of the page is before the person. */
export const drawn = (page: Page) =>
  shown(stage(page).locator("canvas:not([hidden])"), { timeout: STEP_MS });

interface Sized {
  readonly width: number;
  readonly height: number;
}

const near = (one: Sized, other: Sized) =>
  Math.abs(one.width - other.width) <= 1 && Math.abs(one.height - other.height) <= 1;

/**
 * Waits until the page there has the size it takes for this window, which is never larger than the
 * pane that shows it there, and until a picture of that size is before the person, pixel for pixel.
 * A click before that misses, as the page moves under it.
 */
const untilSettled = (page: Page, { page: there }: RunningApp, tab: Page) =>
  until("the page at the size it keeps", async () => {
    const [room, drew, pane, now] = await Promise.all([
      page.locator("[data-part=page-room]").boundingBox(),
      stage(page).locator("canvas").boundingBox(),
      there.locator("[data-part=page]").boundingBox(),
      tab.evaluate(() => ({ width: innerWidth, height: innerHeight })),
    ]);
    if (room === null || drew === null || pane === null) return undefined;
    const width = Math.min(room.width, pane.width);
    const height = Math.min(room.height, pane.height);
    return near(now, { width, height }) && near(drew, now) ? true : undefined;
  });

/** The person opens the application's page from its card, and takes it. */
export async function takes({ page, home, say }: Both, tab: Page): Promise<void> {
  await drawn(page);
  await press(page, say("browser.takeControl"));
  await shown(line(page).getByText(say("other.page.line.yours")), { timeout: STEP_MS });
  await untilSettled(page, home, tab);
}

/** Where the middle of `target`, which the tab there shows, lies in this window. */
async function placeOf(page: Page, target: Locator) {
  const [at, wide, room] = await Promise.all([
    target.boundingBox(),
    target.page().evaluate(() => innerWidth),
    stage(page).boundingBox(),
  ]);
  assert.ok(at !== null && room !== null, "The page shows no such thing");
  const scale = room.width / wide;
  return {
    x: room.x + (at.x + at.width / 2) * scale,
    y: room.y + (at.y + at.height / 2) * scale,
  };
}

export async function clicks(page: Page, target: Locator): Promise<void> {
  const { x, y } = await placeOf(page, target);
  await page.mouse.click(x, y);
}

/** `tries` until `done`, as a person does who reads that their click did not go in. */
async function untilIn(
  both: Both,
  tries: () => Promise<void>,
  done: () => Promise<boolean>,
): Promise<void> {
  const { page, say } = both;
  const missed = line(page).getByText(say("other.page.line.missed"));
  await tries();
  const went = await until("what the click did", async () => {
    if (await done()) return "in";
    return (await missed.count()) > 0 ? "missed" : undefined;
  });
  if (went === "missed") await untilIn(both, tries, done);
}

export const clicksUntil = (both: Both, target: Locator, done: () => Promise<boolean>) =>
  untilIn(both, () => clicks(both.page, target), done);

export const holds = (field: Locator, text: string) =>
  until(`"${text}" in the page's field`, async () =>
    (await field.inputValue()) === text ? true : undefined,
  );

/** The person clicks `field` and types at once, as nobody waits for a field to be ready. */
export async function types(both: Both, field: Locator, text: string): Promise<void> {
  const { page } = both;
  const writes = async () => {
    await clicks(page, field);
    await page.keyboard.type(text);
  };
  await untilIn(both, writes, async () => (await field.inputValue()) === text);
}

/** Chooses `option` in the list `target` of the page, by typing a part of its name. */
export async function chooses(both: Both, target: Locator, option: string): Promise<void> {
  const { page } = both;
  const list = page.locator("[data-part=picker]");
  await clicksUntil(both, target, async () => (await list.count()) > 0);
  await shown(list.getByRole("option", { name: option, exact: true }));
  await page.keyboard.type(option);
  await page.keyboard.press("Enter");
  await shown(list, { state: "detached" });
  await holds(target, option);
}

const DRAFT = "Your draft is saved.";
const SEND = "Send your application?";
const draftSaid = (page: Page) => page.getByRole("dialog").filter({ hasText: DRAFT });
/** The page there says something by itself, which waits for the person. */
async function saysDraft(tab: Page): Promise<void> {
  const opened = tab.waitForEvent("dialog");
  await tab.evaluate((words) => {
    setTimeout(() => alert(words));
  }, DRAFT);
  await opened;
}

/** Answers a message of the page with a double press of the mouse. The message closes on the first
 * one, and the second must not go to what the page has under it. */
export async function answersTwice(both: Both, tab: Page): Promise<void> {
  const { page, say } = both;
  await tab.evaluate(() => {
    const { dataset } = document.documentElement;
    const notes = ({ target }: Event) => {
      const id = target instanceof Element && target.id !== "" ? target.id : "no field";
      dataset["pressed"] = [dataset["pressed"] ?? [], id].flat().join(", ");
    };
    addEventListener("pointerdown", notes, true);
  });
  await saysDraft(tab);
  await draftSaid(page)
    .getByRole("button", { name: say("other.page.ok"), exact: true })
    .click();
  await shown(draftSaid(page), { state: "detached" });
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  // Whatever went to the page before this is in it by then.
  await types(both, tab.locator("#full_name"), "Rana");
  const pressed = await tab.evaluate(() => document.documentElement.dataset["pressed"]);
  assert.equal(pressed, "full_name");
}

/** Enter that is still down from the page answers no question of the page that opened with it. */
export async function holdsEnter({ page, say }: Both, tab: Page): Promise<void> {
  const asked = page.getByRole("dialog").filter({ hasText: SEND });
  const noted = (name: string) => tab.evaluate((of) => document.documentElement.dataset[of], name);
  // With no field chosen there, the press itself does nothing. It is over before the page asks, as
  // one on its way would else come once the question closed.
  await tab.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.addEventListener("keyup", ({ key }) => {
      document.documentElement.dataset["key"] = key;
    });
  });
  await stage(page).focus();
  await page.keyboard.down("Enter");
  await until("Enter in the page", () => noted("key"));
  const opened = tab.waitForEvent("dialog");
  await tab.evaluate((words) => {
    setTimeout(() => {
      document.documentElement.dataset["said"] = String(confirm(words));
    });
  }, SEND);
  await opened;
  const ok = asked.getByRole("button", { name: say("other.page.ok"), exact: true });
  await until("OK to take a press", async () => (await ok.isEnabled()) || undefined);
  // The keyboard says it again and again until the person lets go.
  for (const _ of Array.from({ length: 5 })) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await shown(asked);
  // A new press takes the safe answer, as the site may send the form on the other one.
  await page.keyboard.press("Enter");
  await shown(asked, { state: "detached" });
  assert.equal(await until("the answer", () => noted("said")), "false");
}

/** A message of the page waits until the person closes Settings, which cover the page. */
export async function waitsUnderSettings({ page, say }: Both, tab: Page): Promise<void> {
  const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
  await page.evaluate(() => {
    location.hash = "#settings/general";
  });
  await shown(settings);
  await saysDraft(tab);
  await settings.getByRole("button", { name: say("settings.close") }).click();
  await shown(draftSaid(page));
  await draftSaid(page)
    .getByRole("button", { name: say("other.page.ok"), exact: true })
    .click();
  await shown(draftSaid(page), { state: "detached" });
}

/** Fills the steps of the page up to Submit: the name, a list, a message of its own and a code. */
export async function fillsForm(
  both: Both,
  on: Page | FrameLocator,
  { name, city }: { readonly name: string; readonly city: string },
): Promise<void> {
  const { page, say } = both;
  await types(both, on.locator("#full_name"), name);
  await chooses(both, on.locator("#city"), city);
  const asks = page
    .getByRole("dialog")
    .filter({ hasText: "Is your name written as in your passport?" });
  await clicksUntil(both, on.locator("#next"), async () => (await asks.count()) > 0);
  await shown(asks);
  await keep(page, `${await page.evaluate(() => document.documentElement.lang)}-message`);
  await asks.getByRole("button", { name: say("other.page.ok"), exact: true }).click();
  await shown(asks, { state: "detached" });
  await shown(on.locator("#code"), { timeout: STEP_MS });
  await types(both, on.locator("#code"), "482916");
  await clicksUntil(both, on.locator("#verify"), () => on.locator("#submit").isVisible());
  assert.equal(await on.locator("#shown").textContent(), `${name}, ${city}`);
}

/** The card of the page that needs the person, with the way to it. */
export async function opensPage({ page, say }: Both): Promise<void> {
  const needs = say("other.there.formHere", { computer: inside(say) });
  await shown(part(page).getByText(needs), { timeout: STEP_MS });
  await part(page)
    .getByRole("link", { name: say("other.page.open"), exact: true })
    .click();
  await shown(
    page.getByRole("heading", { name: say("other.page.title", { computer: inside(say) }) }),
  );
}
