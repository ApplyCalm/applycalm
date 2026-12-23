// A message about a field of the form, sent while the agent's request waits, in a run with the
// person's own setup (ARCHITECTURE §3.3): it queues as any such message does, and answers nothing.
// Codex is scripted, on a made-up form. Pictures go to dist/e2e/approvals.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts approval-point
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { assertNoErrorsLogged, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { COMMAND } from "./approval-asks.ts";
import { asking, cardOf, closeForms, keptAnswers, PICTURES, press } from "./approval-steps.ts";
import { handoff, read, toFill, turnsIn, type } from "./fill-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { connected } from "./helper-steps.ts";
import { heard, stopNote, toldData } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});
const FORM = forms.pageUrl("point-at");

const CITY = "City you live in";
const NOTE = "The city should say Berlin.";
const TURNS = turnsIn("en", FORM, [
  { calls: [read, type(CITY, "Porto")], asks: [{ ...COMMAND, afterCalls: true }], waits: true },
  { calls: [read, handoff("ready_to_submit", "I read your note. Read the form.")] },
]);

void test("a field pointed at while a request waits queues with its message", LIMIT, async () => {
  const say = messagesOf("en");
  const settings = { language: "en", appearance: "light", ownSetup: true } as const;
  const app = await connected("approval-point", settings, TURNS);
  const { page, userData } = app;
  try {
    await toFill(page, say, FORM);
    const card = await asking(page, say("approval.command"));
    await page.locator("[data-part=point]").click();
    const bar = page.locator("[data-part=point-bar]");
    await bar.getByRole("button", { name: say("point.next") }).click();
    await shown(page.locator("[data-part=point-name]").getByText(CITY, { exact: true }));
    await bar.getByRole("button", { name: say("point.add") }).click();
    await shown(page.locator("[data-part=pointed-fields]").getByText(CITY));
    await page.getByRole("textbox", { name: say("composer.label") }).fill(NOTE);
    await page.getByRole("button", { name: say("composer.queue"), exact: true }).click();
    const queued = page.locator("[data-part=feed] li").filter({ hasText: NOTE });
    await shown(queued.getByText(say("feed.unread"), { exact: true }), { timeout: STEP_MS });
    await shown(queued.locator("[data-part=pointed-fields]").getByText(CITY));
    // It waits for the next turn, and the request waits on for the person's own answer.
    assert.equal(await page.getByRole("button", { name: say("feed.steerQueued") }).count(), 0);
    assert.equal(await cardOf(page).count(), 1);
    assert.deepEqual([await keptAnswers(page), heard(userData, COMMAND.method)], [[], []]);
    await attachmentShot(page, join(PICTURES, "point-en-light.png"));
    await press(card, say("approval.allow"));
    await shown(cardOf(page), { state: "detached", timeout: STEP_MS });
    await shown(queued.getByText(say("feed.unread"), { exact: true }));
    // The turn works on without the message, until the person stops it and starts the next.
    await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
    await shown(stopNote(page, say), { timeout: STEP_MS });
    await page.getByRole("button", { name: say("run.tryAgain"), exact: true }).click();
    await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
      timeout: STEP_MS,
    });
    assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "accept" }]);
    assert.deepEqual(await keptAnswers(page), ["allowed"]);
    // The turn after it is told of the message and its field, and the one at work was not.
    const [last, before] = [toldData(userData).at(-1), toldData(userData).at(-2)];
    assert.ok(last?.includes(NOTE) && last.includes(CITY));
    assert.ok(!before?.includes(NOTE));
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
    assertNoErrorsLogged(userData);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
