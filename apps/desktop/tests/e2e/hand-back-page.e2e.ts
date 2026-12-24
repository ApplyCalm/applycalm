// Hand back gives the agent the page the person sees as they press it, and none that shows in
// another application alone, though the turn takes that tab (ARCHITECTURE §4.5). Made-up data only.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts hand-back-page
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { browserBar, handoff, read, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { heard, send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const TYPED = forms.pageUrl("employer");
const TYPED_TEXT = "Careers at Orchard Lane";
const say = messagesOf("en");

const paused = { calls: [read, handoff("button_needs_human", "Review the form.")] };
const own = { name: "ac_browser_navigate", arguments: { target: { kind: "confirmed-form" } } };
const again = { calls: [read, own, ...paused.calls] };

/** An application whose first turn only ended, and one whose fill waits for its Hand back. */
async function twoJobs(name: string) {
  const turns = [{ calls: [] }, ...turnsIn("en", FORM, [paused])];
  const app = await appWith(name, "en", turns);
  const { page, userData } = app;
  try {
    await send(page, say, `${TYPED}?other`);
    await untilEnded(page, "ended");
    const other = shownId(page);
    await page
      .getByRole("navigation", { name: say("frame.workingOn") })
      .getByRole("button", { name: say("start.newApplication"), exact: true })
      .click();
    await toFill(page, say, FORM, "handoff");
    await untilEnded(page, "ended");
    return { userData, other, filled: shownId(page) };
  } finally {
    await app.close();
  }
}

const openJob = (page: Page, id: string) =>
  page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);

/** Opens the page in the application `id`, as the person does from the browser bar. */
async function typesPage(page: Page, id: string) {
  await openJob(page, id);
  const field = page.getByRole("textbox", { name: say("browser.address") });
  await field.fill(TYPED);
  await field.press("Enter");
  await shown(browserBar(page).getByText(TYPED_TEXT).first(), { timeout: STEP_MS });
}

/**
 * Starts the app again, so no application has a tab, whose agent makes `turns`. The person opens
 * the page in the application `typedIn`, and `body` goes on in `filled`.
 */
async function startedAgain(
  { userData, filled }: { readonly userData: string; readonly filled: string },
  typedIn: string,
  turns: readonly object[],
  body: (on: { page: Page; pressed: (reads: number) => Promise<string[]> }) => Promise<void>,
) {
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(userData, { language: "en", appearance: "light" });
  const { page } = app;
  const reads = () => heard(userData, "ac_browser_snapshot").map((one) => JSON.stringify(one));
  /** Presses Hand back once the agent is done, and gives the `count` reads of its turn. */
  const pressed = async (count: number) => {
    const before = reads().length;
    await browserBar(page)
      .getByRole("button", { name: say("browser.handBack") })
      .click({ timeout: STEP_MS });
    return until("the reads of its turn", () => {
      const now = reads().slice(before);
      return now.length === count ? now : undefined;
    });
  };
  try {
    await shown(page.locator("[data-part=sidebar]"));
    await typesPage(page, typedIn);
    await openJob(page, filled);
    await body({ page, pressed });
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
  } finally {
    await app.close();
  }
}

void test("Hand back gives no page the person opened in another application", LIMIT, async () => {
  const jobs = await twoJobs("hand-back-other");
  // Its first turn takes the tab and ends with the other application's page still in it.
  await startedAgain(jobs, jobs.other, [paused, again], async ({ page, pressed }) => {
    const empty = browserBar(page).getByText(say("browser.noPage"));
    await shown(empty, { timeout: STEP_MS });
    const [first] = await pressed(1);
    assert.match(first ?? "", /The tab shows no page yet/);
    await untilEnded(page, "ended");
    await shown(empty, { timeout: STEP_MS });
    const [second, opened] = await pressed(2);
    assert.match(second ?? "", /The tab shows no page yet/, "nor does the next Hand back");
    assert.ok(opened?.includes(`"address":"${FORM}"`), "the turn goes on with its own form");
  });
});

void test("Hand back gives a page the person opened in that application", LIMIT, async () => {
  const jobs = await twoJobs("hand-back-own");
  await startedAgain(jobs, jobs.filled, [again], async ({ pressed }) => {
    const [first, opened] = await pressed(2);
    assert.ok(first?.includes(TYPED_TEXT), first);
    assert.ok(opened?.includes(`"address":"${FORM}"`));
  });
});

void test("the app never came to the front while the tests ran", neverInFront);
