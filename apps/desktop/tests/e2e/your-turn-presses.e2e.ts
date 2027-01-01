// A press on Your turn that lands on what came up or moved under the pointer a moment before: the
// next application's answer, another address, or the page of a site. It does nothing, as the person
// aimed at something else. The AI is the scripted stand-in and every employer is made up.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts your-turn-presses
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { SMALLEST } from "../../src/main/window-place.ts";
import { HOLD_MS } from "../../src/renderer/workspace/more-menu.ts";
import { startFormServer } from "../forms/server.ts";
import { stopClock } from "./approval-steps.ts";
import { LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import {
  addressOf,
  asksDoubtful,
  HARBOUR,
  type Job,
  jobShown,
  MORE,
  ORCHARD,
  said as answerSaid,
  SAME,
  seedAddresses,
  seedSame,
  turnPage,
} from "./turn-steps.ts";
import { awayAfter, PAGE_THERE } from "./waits.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LOCAL: Job = { company: "Lever", role: "Support Engineer", form: forms.pageUrl("lever") };
const TURNS = [{ calls: [], says: "I opened the form." }];
/** As low as the window goes, so the list of addresses scrolls. */
const LOW = { width: 1280, height: SMALLEST.height };

/** Waits until every card stood long enough to be read, so each takes a press again. */
const stands = (page: Page) =>
  shownWhen(page, () => document.querySelector("[data-part=your-turn] [data-moved]") === null);

/** The middle of `part`, for a pointer that stays there while something else comes up. */
async function middle(part: Locator) {
  await shown(part, { timeout: STEP_MS });
  const box = await part.boundingBox();
  assert.ok(box);
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

/** The person's answers an application kept: a question's words, or whether an address is right. */
const said = (page: Page, id: number) =>
  page.evaluate(async (of) => {
    const { runs } = await window.applycalm.getJob(of);
    return runs.flatMap(({ events }) =>
      events.flatMap((event) => {
        if (event.kind === "answer") return ["text" in event ? event.text : null];
        return event.kind === "siteAnswer" ? [String(event.confirmed)] : [];
      }),
    );
  }, String(id));

void test("a double click on an answer leaves the next application's question", LIMIT, async () => {
  const app = await appWith("your-turn-same", "en", TURNS);
  const { page, userData } = app;
  try {
    const { harbour, quarry } = await seedSame(userData);
    await goTo(page, `#applications/turn/questions/${harbour}`);
    const [yes = "", no = ""] = SAME.options;
    const kept = messagesOf("en")("turn.said.answered", { name: `\u2068${HARBOUR.company}\u2069` });
    const job = (id: number) => page.locator(`[data-part=turn-job][data-application="${id}"]`);
    const option = (id: number, name: string) => job(id).getByRole("button", { name, exact: true });
    const at = await middle(option(harbour, yes));
    await stands(page);
    await stopClock(page);
    await page.mouse.click(...at);
    // The line that says the answer was kept stands over the next one, so it comes a little lower.
    await shown(answerSaid(page).getByText(kept, { exact: true }), { timeout: STEP_MS });
    await page.mouse.click(...(await middle(option(quarry, yes))), { clickCount: 2 });
    await page.clock.runFor(HOLD_MS);
    await option(quarry, no).click();
    await shown(job(quarry), { state: "detached", timeout: STEP_MS });
    assert.deepEqual(await said(page, harbour), ["true", yes]);
    assert.deepEqual(await said(page, quarry), ["true", no]);
  } finally {
    await app.close();
  }
});

const yesTo = (page: Page, say: Say, id: number) =>
  addressOf(page, id).getByRole("button", { name: say("site.confirm"), exact: true });

/** Answers a no, which only an address with no answer yet takes. */
async function refuses(page: Page, say: Say, id: number) {
  await page.clock.runFor(HOLD_MS);
  const no = addressOf(page, id).getByRole("button", { name: say("site.reject"), exact: true });
  await no.click();
  await shown(addressOf(page, id), { state: "detached", timeout: STEP_MS });
  assert.deepEqual(await said(page, id), ["false"]);
}

void test("a double click on a yes leaves the next address unanswered", LIMIT, async () => {
  const app = await appWith("your-turn-twice", "en", TURNS);
  const { page, userData } = app;
  const say = messagesOf("en");
  try {
    const { tallbird } = await seedAddresses(userData, LOCAL);
    const next = await asksDoubtful(userData);
    await goTo(page, "#applications/turn");
    const at = await middle(yesTo(page, say, tallbird));
    await stands(page);
    await stopClock(page);
    await page.mouse.click(...at);
    await shown(addressOf(page, tallbird), { state: "detached", timeout: STEP_MS });
    // The rows went from their places with the answer, so the next yes stands where it did not.
    await page.mouse.click(...(await middle(yesTo(page, say, next))), { clickCount: 2 });
    await refuses(page, say, next);
    assert.deepEqual(await said(page, tallbird), ["true"]);
  } finally {
    await app.close();
  }
});

/** Says no to the address of `id` from elsewhere, as the phone does, so the page shows no message. */
const refusedElsewhere = (page: Page, id: number) =>
  page.evaluate(async (application) => {
    const { runs } = await window.applycalm.getJob(application);
    const card = runs.flatMap(({ events }) => events).findLast(({ kind }) => kind === "site");
    if (card?.kind !== "site") throw new Error("It asks about no address");
    const { domain, at: asked } = card;
    await window.applycalm.answerSite({ application, domain, asked, confirmed: false });
  }, String(id));

void test("a row that comes down as the end of the list goes takes no press", LIMIT, async () => {
  const app = await appWith("your-turn-end", "en", TURNS);
  const { page, userData } = app;
  const say = messagesOf("en");
  const no = (id: number) =>
    addressOf(page, id).getByRole("button", { name: say("site.reject"), exact: true });
  try {
    const { lumen, local } = await seedAddresses(userData, LOCAL, MORE);
    await setPageSize(page, LOW);
    await goTo(page, "#applications/turn");
    await shown(no(local), { timeout: STEP_MS });
    await turnPage(page).evaluate((list) => list.scrollTo(0, list.scrollHeight));
    const at = await middle(no(local));
    await stands(page);
    await stopClock(page);
    await refusedElsewhere(page, local);
    await shown(addressOf(page, local), { state: "detached", timeout: STEP_MS });
    // The list is shorter, so the browser scrolls it back and the row above comes to this place.
    const box = await no(lumen).boundingBox();
    assert.ok(box && at[1] > box.y && at[1] < box.y + box.height, JSON.stringify({ at, box }));
    await page.mouse.click(...at);
    await refuses(page, say, lumen);
  } finally {
    await app.close();
  }
});

void test("a row that comes down as one in the middle goes takes no press", LIMIT, async () => {
  const app = await appWith("your-turn-middle", "en", TURNS);
  const { page, userData } = app;
  const say = messagesOf("en");
  const no = (id: number) =>
    addressOf(page, id).getByRole("button", { name: say("site.reject"), exact: true });
  try {
    await seedAddresses(userData, LOCAL, MORE);
    await setPageSize(page, LOW);
    await goTo(page, "#applications/turn");
    const rows = turnPage(page).locator("[data-part=address]");
    await shown(rows.nth(2), { timeout: STEP_MS });
    const [above = 0, gone = 0] = await rows.evaluateAll((all) =>
      all.slice(1, 3).map((row) => Number(row.getAttribute("data-application"))),
    );
    // The top of the list cuts the row that goes, so the browser keeps the one under it in place.
    await turnPage(page).evaluate((list) => {
      const row = list.querySelectorAll("[data-part=address]")[2];
      const over = list.getBoundingClientRect().top - (row?.getBoundingClientRect().top ?? 0);
      list.scrollBy(0, 6 - over);
    });
    const at = await middle(no(gone));
    await stands(page);
    await stopClock(page);
    await refusedElsewhere(page, gone);
    await shown(addressOf(page, gone), { state: "detached", timeout: STEP_MS });
    const box = await no(above).boundingBox();
    assert.ok(box && at[1] > box.y && at[1] < box.y + box.height, JSON.stringify({ at, box }));
    await page.mouse.click(...at);
    await refuses(page, say, above);
  } finally {
    await app.close();
  }
});

void test("a new address takes no press as it comes up under the pointer", LIMIT, async () => {
  const app = await appWith("your-turn-arrives", "en", TURNS);
  const { page, userData } = app;
  const say = messagesOf("en");
  try {
    const { lumen } = await seedAddresses(userData, LOCAL);
    await goTo(page, "#applications/turn");
    const reached = turnPage(page).locator("[data-part=reached]");
    await shown(reached.getByText(ORCHARD.company, { exact: true }), { timeout: STEP_MS });
    const before = await reached.boundingBox();
    assert.ok(before);
    await stands(page);
    await stopClock(page);
    const added = await asksDoubtful(userData);
    // The app hears of what another connection wrote once something of an application changes.
    await page.evaluate((input) => window.applycalm.renameApplication(input), {
      application: String(lumen),
      name: "Lamp Maker by hand",
    });
    const [x, y] = await middle(yesTo(page, say, added));
    assert.ok(x > before.x && y > before.y, "it came up where the list of the others stood");
    await page.mouse.click(x, y);
    await refuses(page, say, added);
  } finally {
    await app.close();
  }
});

void test("a double click on Open page never lands on the page it opens", LIMIT, async () => {
  const app = await appWith("your-turn-opens", "en", TURNS);
  const { page, userData } = app;
  const say = messagesOf("en");
  try {
    const { local } = await seedAddresses(userData, LOCAL);
    await goTo(page, "#applications/turn");
    const open = addressOf(page, local).getByRole("button", { name: say("site.open") });
    await open.scrollIntoViewIfNeeded();
    const [x, y] = await middle(open);
    await stands(page);
    const away = await awayAfter(page, () => page.mouse.click(x, y), PAGE_THERE);
    const box = await page.locator(PAGE_THERE.part).boundingBox();
    assert.ok(box);
    const over = x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
    assert.ok(over, "the page came up under the pointer");
    assert.ok(away >= HOLD_MS - 1, `The page was there after ${away} ms`);
    // The keys press nothing that comes up, so they need no wait.
    await page.getByRole("button", { name: say("turn.closePage"), exact: true }).click();
    await shown(page.locator("[data-part=browser]"), { state: "detached" });
    await open.press("Enter");
    await shown(page.locator(PAGE_THERE.part), { timeout: STEP_MS });
    assert.equal(await jobShown(page).count(), 0);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
