// A form the page sends by itself after the agent's act waits for the person (ARCHITECTURE §4.4).
// Once they let it go, the application moves to Applied once, and one kept back moves nothing
// (§4.7), in the real app on a made-up site no playbook knows.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { handoff, read, tabPage, tick, toFill, turnsIn } from "./fill-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const PAGE = forms.pageUrl("person-sends");
const SITE = new URL(PAGE).host;
const say = messagesOf("en");
// Made-up data only (AGENTS.md, rule 8).
const DONE = "The form is filled. Read it, then press Submit application yourself.";
const TICK = {
  calls: [read, tick("I can work from home", 0, "checkbox"), handoff("ready_to_submit", DONE)],
};

interface Held {
  readonly page: Page;
  readonly tab: Page;
  /** The button of the held form's line. */
  readonly sendIt: ReturnType<Page["getByRole"]>;
  /** How many forms `path` got since the test began. */
  readonly got: (path: string) => number;
}

/** Runs `body` once the agent's tick made the page of `form` send something, which its tab holds. */
async function onHeld(name: string, form: string, body: (on: Held) => Promise<void>) {
  const address = `${PAGE}#${form}`;
  const from = forms.requests.length;
  const got = (path: string) =>
    forms.requests.slice(from).filter((one) => one.method === "POST" && one.path === path).length;
  const app = await appWith(`applied-held-${name}`, "en", turnsIn("en", address, [TICK]));
  try {
    const { page } = app;
    await toFill(page, say, address, "handoff");
    const sendIt = page.getByRole("button", { name: say("feed.sendIt") });
    await shown(sendIt, { timeout: STEP_MS });
    assert.deepEqual(await ends(page), { status: "ready", moves: 0, lines: [] });
    await body({ page, tab: tabPage(app, address), sendIt, got });
  } finally {
    await app.close();
  }
}

/** The status, how often the application moved to Applied, and each line on how a form ended. */
async function ends(page: Page) {
  const stored = await page.evaluate(async () => {
    const job = (await window.applycalm.listApplications())[0];
    const record = await window.applycalm.getRecord(job?.id ?? "");
    return { status: job?.status, moves: record.moves.map((move) => move.status) };
  });
  const lines = await page.locator('[data-part="sent-form"]').getByText(SITE).allInnerTexts();
  return { ...stored, moves: stored.moves.filter((to) => to === "applied").length, lines };
}

const line = (page: Page) => page.locator('[data-part="sent-form"]').last();
const submit = (tab: Page) =>
  tab.getByRole("button", { name: "Submit application" }).click({ delay: 80 });
const APPLIED = { status: "applied", moves: 1, lines: [say("feed.applied", { site: SITE })] };
const ASKED = { status: "ready", moves: 0, lines: [say("feed.maybeSent", { site: SITE })] };

void test(
  "the person's own Submit, in place of the same form held, moves the application once",
  LIMIT,
  () =>
    onHeld("submits", "script=/sent/json=/sent/json=3", async ({ page, tab, sendIt, got }) => {
      await submit(tab);
      await shown(line(page), { timeout: STEP_MS });
      assert.deepEqual(await ends(page), APPLIED);
      assert.equal(await sendIt.count(), 0, "nothing waits any more");
      assert.equal(got("/sent/json"), 1);
    }),
);

void test("Send it on a form its page sent three times moves the application once", LIMIT, () =>
  onHeld("sends", "script=/sent/json=/sent/json=3", async ({ page, sendIt, got }) => {
    await sendIt.click();
    await shown(line(page), { timeout: STEP_MS });
    assert.deepEqual(await ends(page), APPLIED);
    assert.equal(got("/sent/json"), 1);
  }),
);

void test(
  "thanks for one form while another is kept back asks, and the other still waits",
  LIMIT,
  () =>
    onHeld("kept", "script=/sent/json=/applications=3", async ({ page, tab, sendIt, got }) => {
      await submit(tab);
      await shown(line(page), { timeout: STEP_MS });
      assert.deepEqual(await ends(page), ASKED);
      assert.equal(await sendIt.count(), 1, "the form kept back is still the person's to send");
      assert.deepEqual([got("/sent/json"), got("/applications")], [1, 0]);
    }),
);

void test("the app never came to the front while the tests ran", neverInFront);
