// How a form the person sends ends in the real app, on made-up sites no playbook knows (PRD,
// Journey B step 9): the application moves to Applied only when the page says it arrived, and every
// other end moves nothing and offers Mark as applied.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const PAGE = forms.pageUrl("person-sends");
const SITE = new URL(PAGE).host;
const say = messagesOf("en");
// Made-up data only (AGENTS.md, rule 8).
const DONE = "The form is filled. Read it, then press Submit application yourself.";
const FILL = { calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", DONE)] };

/** The app's page and its tab, on the form of person-sends.html that the address names. */
interface OnForm {
  readonly page: Page;
  readonly tab: Page;
}

/** Runs `body` once the agent handed a form over and the tab shows the form `form` names. */
async function onForm(name: string, form: string, body: (on: OnForm) => Promise<void>) {
  const filled = `${PAGE}#loads`;
  const app = await appWith(`sends-${name}`, "en", turnsIn("en", filled, [FILL]));
  try {
    const { page } = app;
    await toFill(page, say, filled, "handoff");
    const tab = tabPage(app, filled);
    await tab.evaluate((hash) => {
      location.hash = hash;
    }, form);
    await tab.reload();
    await body({ page, tab });
  } finally {
    await app.close();
  }
}

const submit = (tab: Page) => tab.getByRole("button", { name: "Submit application" }).click();
const line = (page: Page) => page.locator('[data-part="sent-form"]');

/** Ends once the feed says how the form ended, and gives what the feed and the status say. */
async function ending(page: Page) {
  await shown(line(page), { timeout: STEP_MS });
  const status = await page.evaluate(
    async () => (await window.applycalm.listApplications())[0]?.status,
  );
  const words = await line(page).getByText(SITE).innerText();
  return { status, words };
}

const APPLIED = { status: "applied", words: say("feed.applied", { site: SITE }) };
const ASKED = { status: "ready", words: say("feed.maybeSent", { site: SITE }) };

for (const [name, form, end] of [
  ["a page of thanks", "loads", APPLIED],
  ["a redirect to a page of thanks", "loads=/sent/redirect", APPLIED],
  ["a page of thanks in Arabic", "loads=/sent/arabic", APPLIED],
  ["a page that says a step is saved", "loads=/sent/saved", ASKED],
  ["no answer", "loads=/unanswered", ASKED],
  ["a failed script", "script=/sent/broken", ASKED],
  ["a search's results", "search", ASKED],
  // Its next page lists an application of another day.
  ["a sign-in", "sign-in", ASKED],
] as const)
  void test(`a form that ends with ${name} is ${end.status}`, LIMIT, () =>
    onForm(name.replaceAll(" ", "-"), form, async ({ page, tab }) => {
      await submit(tab);
      assert.deepEqual(await ending(page), end);
    }),
  );

void test(
  "a step that saves tells of nothing, and the last step moves the application",
  LIMIT,
  () =>
    onForm("steps", "steps", async ({ page, tab }) => {
      await tab.getByRole("button", { name: "Save and continue" }).click();
      await shown(tab.getByRole("heading", { name: "Step 2 of 2" }), { timeout: STEP_MS });
      assert.equal(await line(page).count(), 0);
      await submit(tab);
      assert.deepEqual(await ending(page), APPLIED);
      assert.equal(await line(page).count(), 1, "the saved step has no line");
    }),
);

void test(
  "an answer the page saves as it is given tells of nothing, and its form does",
  LIMIT,
  () =>
    onForm("saves", "script=/sent/json", async ({ page, tab }) => {
      const saved = tab.waitForResponse((response) => response.url().endsWith("/sent/json"));
      await tab.getByRole("checkbox", { name: "I can work from home" }).check();
      await saved;
      await submit(tab);
      assert.deepEqual(await ending(page), APPLIED);
      assert.equal(await line(page).count(), 1, "the saved answer has no line");
    }),
);

void test("the app never came to the front while the tests ran", neverInFront);
