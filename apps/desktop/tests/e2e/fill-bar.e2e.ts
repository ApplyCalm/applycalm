// The browser bar during a fill turn in the real app (ARCHITECTURE §4.3): Reload, an address, Back
// and Forward each give the person the tab and end the turn, as a click in the tab does. The owner
// chose this on 2026-12-07.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { browserBar, read, tabPage, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { endings } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");
// The same form at a second address, so the tab has a page to go back to.
const AGAIN = `${FORM}?again=1`;
/** A fill turn that types one field, then works until it is stopped. */
const WAITING_TURN = { calls: [read, type("First name *", "Rana")], waits: true };

/** Sends `text` from the bar's address field, as the person's Enter does. */
async function goTo(bar: Locator, say: Say, text: string): Promise<void> {
  const address = bar.getByRole("textbox", { name: say("browser.address") });
  await address.fill(text);
  await address.press("Enter");
}

/**
 * While a fill turn drives the tab, `press` on the bar ends it as the person's taking the tab,
 * and Hand back starts the next one.
 */
async function takes(page: Page, say: Say, press: (bar: Locator) => Promise<void>) {
  const bar = browserBar(page);
  await shown(bar.getByRole("button", { name: say("browser.takeControl") }), { timeout: STEP_MS });
  await press(bar);
  await untilEnded(page, "ended: tookControl");
  await shown(bar.getByText(say("browser.personDriving")));
  await bar.getByRole("button", { name: say("browser.handBack") }).click();
}

void test(
  "Reload, an address, Back and Forward on the browser bar each end the fill turn, and words that are no address do not",
  LIMIT,
  async () => {
    const fills = [WAITING_TURN, WAITING_TURN, WAITING_TURN, WAITING_TURN, WAITING_TURN];
    const app = await appWith("fill-bar", "en", turnsIn("en", FORM, fills));
    const say = messagesOf("en");
    const named = (name: Parameters<Say>[0]) => (bar: Locator) =>
      bar.getByRole("button", { name: say(name) }).click();
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const bar = browserBar(page);
      // Words that are no address open nothing, so the agent keeps the tab.
      await goTo(bar, say, "not an address");
      await shown(bar.locator('input[aria-invalid="true"]'));
      await takes(page, say, named("browser.reload"));
      await takes(page, say, (shownBar) => goTo(shownBar, say, AGAIN));
      await takes(page, say, named("browser.back"));
      await takes(page, say, named("browser.forward"));
      // The fifth turn drives the tab, and nothing has taken it.
      await shown(bar.getByRole("button", { name: say("browser.takeControl") }), {
        timeout: STEP_MS,
      });
      const taken = (await endings(page)).filter((ending) => ending === "ended: tookControl");
      assert.equal(taken.length, 4);
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

// The agent drives the first tab only, and a click in another tab takes nothing from it.
void test("Reload on a tab the page opened leaves the fill turn its own tab", LIMIT, async () => {
  const app = await appWith("fill-bar-child", "en", turnsIn("en", FORM, [WAITING_TURN]));
  const say = messagesOf("en");
  try {
    const { page } = app;
    await toFill(page, say, FORM);
    const bar = browserBar(page);
    await tabPage(app, FORM).evaluate(() => window.open("/account") !== null);
    const strip = page.getByRole("list", { name: say("browser.tabs") });
    await strip.getByRole("button", { name: "Orchard Lane account" }).click({ timeout: STEP_MS });
    await shown(strip.locator('button[aria-current="true"]', { hasText: "Orchard Lane account" }));
    const account = tabPage(app, new URL("/account", FORM).href);
    await account.evaluate(() => {
      document.title = "Marked";
    });
    await shown(strip.locator('button[aria-current="true"]', { hasText: "Marked" }));
    await bar.getByRole("button", { name: say("browser.reload") }).click();
    // The page has its own title again once it has loaded anew.
    await shown(strip.locator('button[aria-current="true"]', { hasText: "Orchard Lane account" }), {
      timeout: STEP_MS,
    });
    assert.equal((await endings(page)).at(-1), "working");
    assert.equal(await bar.getByRole("button", { name: say("browser.takeControl") }).count(), 1);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
