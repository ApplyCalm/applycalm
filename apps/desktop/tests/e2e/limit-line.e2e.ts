// The line of applications that rests while the AI account of the next one is at its usage limit, on
// a scripted Codex: none of them starts a run that would only end there too, the app says whose
// limit it is and until when, and they go on after the reset or once the person tries the agent.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts limit-line
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { endWords, inHours, limitedCodex, moveReset, SAID, wayOf, whenOf } from "./limit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";
import { WAKES } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/limit-line");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const FORM = forms.pageUrl("greenhouse");
const PASTED = ["orchard", "birch", "cedar"]
  .map((name) => `${forms.pageUrl("employer")}?${name}`)
  .join("\n");
const calls = firstTurnCalls(FORM);

/** A first turn that ends at the limit, whose reset the agent tells or not, and two that work. */
const turnsWith = (resetsAt?: Date): readonly [object, ...object[]] => [
  {
    calls: calls.slice(0, 1),
    limitAt: { said: SAID, ...(resetsAt && { resetsAt: resetsAt.toISOString() }) },
  },
  { calls },
  { calls, waits: true },
];

const line = (page: Page) => page.locator("[data-part=waiting-line]");
const inLine = (page: Page) =>
  page.evaluate(async () =>
    (await window.applycalm.getLine()).entries.map(({ application }) => application),
  );

/** Pastes three links, whose first application meets the limit, and answers its number. */
async function threeAtLimit(page: Page, say: Say, words: string): Promise<string> {
  await setPageSize(page, { width: 1280, height: 800 });
  await send(page, say, PASTED);
  await shown(page.getByText(words, { exact: true }), { timeout: STEP_MS });
  await shown(line(page).locator("[data-part=line-rests]"), { timeout: STEP_MS });
  // The links join one after another, and the last one may still be on its way.
  await until("both others in the line", async () =>
    (await inLine(page)).length === 2 ? true : undefined,
  );
  return shownId(page);
}

void test("the line rests until the reset and goes on by itself (en-light)", LIMIT, async () => {
  const say = messagesOf("en");
  const reset = inHours(3);
  const { userData, start } = limitedCodex("line-en-light", {
    language: "en",
    appearance: "light",
    resetsAt: reset,
    form: FORM,
    turns: turnsWith(reset),
  });
  const app = await start();
  const { page } = app;
  const name = say("settings.providers.names.codex");
  const words = say("line.rests", { name, when: whenOf(reset, "en").when });
  try {
    const first = await threeAtLimit(page, say, endWords(say, "en", reset));
    await shown(line(page).getByText(words, { exact: true }));
    const [second = "", third = ""] = await inLine(page);
    const reasons = line(page).locator("[data-reason]");
    const rests = say("line.waitsForLimit");
    assert.deepEqual(await reasons.allInnerTexts(), [rests, rests]);
    await attachmentShot(page, join(shots, "rests-en-light.png"));
    // With the first one put aside nothing waits for the person, and Your turn says what the line does.
    const aside = say("limits.snooze", { until: whenOf(reset, "en").until });
    await wayOf(page, aside).click();
    await page.evaluate(() => {
      location.hash = "#applications/turn";
    });
    const empty = page.locator("[data-part=nothing-waits] [data-part=line-rests]");
    await shown(empty.getByText(words, { exact: true }), { timeout: STEP_MS });
    await attachmentShot(page, join(shots, "turn-en-light.png"));
    // The page of one that waits says it over its message box, and the sidebar then leaves it out.
    await line(page).locator(`a[href$='workspace/${second}']`).click();
    const strip = page.locator("[data-part=waits-in-line]");
    await shown(strip.getByText(words, { exact: true }), { timeout: STEP_MS });
    assert.equal(await line(page).locator("[data-part=line-rests]").count(), 0);
    await attachmentShot(page, join(shots, "strip-en-light.png"));
    // The hours go by while the computer sleeps, so the wake tells of it.
    moveReset(userData, first, inHours(-0.01));
    await page.evaluate((woke) => console.info(woke), WAKES);
    await siteCard(page, say, FORM);
    await shown(page.getByRole("heading", { name: JOB.role }));
    // The second one asks the person, so the third one starts.
    await shownRunning(page, third);
  } finally {
    await app.close();
  }
});

/** Waits until the agent works on the application `id`. */
async function shownRunning(page: Page, id: string): Promise<void> {
  const row = page.locator(`[data-part=sidebar] nav[aria-labelledby] a[href$='workspace/${id}']`);
  await shown(row, { timeout: STEP_MS });
  const { running } = await page.evaluate(() => window.applycalm.getLine());
  assert.deepEqual(running, [id]);
}

void test(
  "a limit with no time is tried again in an hour, or by the person (ar-dark)",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const { start } = limitedCodex("line-ar-dark", {
      language: "ar",
      appearance: "dark",
      resetsAt: undefined,
      form: FORM,
      turns: turnsWith(),
    });
    const app = await start();
    const { page } = app;
    const name = say("settings.providers.names.codex");
    try {
      await threeAtLimit(page, say, endWords(say, "ar", undefined));
      const rests = line(page).locator("[data-part=line-rests]");
      const [entry] = await page.evaluate(async () => (await window.applycalm.getLine()).entries);
      const at = new Date(entry?.rests?.at ?? "");
      assert.ok(Math.abs(at.getTime() - inHours(1).getTime()) < 60_000);
      const { when } = whenOf(at, "ar");
      await shown(rests.getByText(say("line.restsUnknown", { name, when }), { exact: true }));
      await attachmentShot(page, join(shots, "unknown-ar-dark.png"));
      const [second = "", third = ""] = await inLine(page);
      await rests.getByRole("button", { name: say("line.startFirst"), exact: true }).click();
      await page
        .locator(`[data-part=sidebar] nav[aria-labelledby] a[href$='workspace/${second}']`)
        .click();
      await siteCard(page, say, FORM);
      // Its run worked, so the account has some of its limit left and the line goes on by itself.
      await shownRunning(page, third);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
