// An AI account that runs out in the middle of an application, on a scripted Codex: the feed says
// when the limit resets, the application goes on by itself only once the person says yes, that yes
// outlives a restart, and one whose reset passed while the app was closed waits for a press. What
// else the page and Settings can say of a limit is in usage-limit-states.e2e.ts.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts usage-limit
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { endings, siteCard } from "./job-steps.ts";
import {
  endWords,
  inHours,
  keysOn,
  limitedCodex,
  limitShots,
  LOOKS,
  moveReset,
  nextLine,
  openAnew,
  reachLimit,
  SAID,
  wayOf,
  whenOf,
} from "./limit-steps.ts";
import { messagesOf } from "./messages.ts";
import { WAKES } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/usage-limit");
rmSync(shots, { recursive: true, force: true });
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");

for (const [language, appearance] of LOOKS) {
  const name = `${language}-${appearance}`;
  void test(
    `an application goes on at the reset once the person says yes (${name})`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const reset = inHours(3);
      const { userData, start, restart } = limitedCodex(name, {
        language,
        appearance,
        resetsAt: reset,
        form: FORM,
      });
      const { when, short } = whenOf(reset, language);
      const goOn = say("limits.wait", { when: short });
      const callOff = say("limits.callOff");
      const words = endWords(say, language, reset);
      const app = await start();
      const { page } = app;
      let id = "";
      try {
        id = await reachLimit(page, say, LINK, words);
        // The line above says it all, so Codex's own words would only say it twice.
        assert.equal(await page.getByText(SAID, { exact: true }).count(), 0);
        assert.equal(await page.locator("[data-part=limit-next]").count(), 0);
        await limitShots(page, shots, `${name}-reached`);
        // The second press of a double click must not call off what the first one began.
        await wayOf(page, goOn).dblclick();
        await shown(nextLine(page, say("limits.goesOn", { when })));
        await shown(wayOf(page, callOff));
        await keysOn(page, callOff);
        const view = await page.evaluate((of) => window.applycalm.getJob(of), id);
        assert.notEqual(view.limitWait, undefined);
        await wayOf(page, callOff).click();
        await shown(wayOf(page, goOn));
        await keysOn(page, goOn);
        await wayOf(page, goOn).click();
        await shown(wayOf(page, callOff));
        await limitShots(page, shots, `${name}-waits`);
      } finally {
        await app.close();
      }
      const again = await restart();
      try {
        await openAnew(again.page, id);
        const goesOn = say("limits.goesOn", { when });
        await shown(nextLine(again.page, goesOn), { timeout: STEP_MS });
        assert.deepEqual(await endings(again.page), ["failed: usageLimit"]);
        // The hours go by while the computer sleeps, so the wake tells of it.
        moveReset(userData, id, inHours(-0.01));
        await openAnew(again.page, id);
        await shown(nextLine(again.page, say("limits.goesOnSoon")), { timeout: STEP_MS });
        await limitShots(again.page, shots, `${name}-soon`);
        await again.page.evaluate((woke) => console.info(woke), WAKES);
        await siteCard(again.page, say, FORM);
        assert.equal((await endings(again.page))[0], "failed: usageLimit");
        // The end that is over says what happened, and offers nothing any more.
        const earlier = again.page.getByText(endWords(say, language, undefined), { exact: true });
        await shown(earlier);
        assert.equal(await again.page.locator("[data-part=limit-ways]").count(), 0);
        await limitShots(again.page, shots, `${name}-earlier`, earlier);
      } finally {
        await again.close();
      }
    },
  );

  void test(
    `a reset that passed while the app was closed waits for the person's press (${name})`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const reset = inHours(3);
      const { userData, start, restart } = limitedCodex(`passed-${name}`, {
        language,
        appearance,
        resetsAt: reset,
        form: FORM,
      });
      const app = await start();
      let id = "";
      try {
        id = await reachLimit(app.page, say, LINK, endWords(say, language, reset));
        const { short } = whenOf(reset, language);
        await wayOf(app.page, say("limits.wait", { when: short })).click();
        await shown(wayOf(app.page, say("limits.callOff")));
      } finally {
        await app.close();
      }
      moveReset(userData, id, inHours(-1));
      const again = await restart();
      const { page } = again;
      try {
        await openAnew(page, id);
        await shown(nextLine(page, say("limits.lapsedReset")), { timeout: STEP_MS });
        assert.deepEqual(await endings(page), ["failed: usageLimit"]);
        await limitShots(page, shots, `${name}-passed`);
        await wayOf(page, say("run.continue")).click();
        await siteCard(page, say, FORM);
      } finally {
        await again.close();
      }
    },
  );
}

void test("an application whose page stayed open goes on in it at the reset", LIMIT, async () => {
  const say = messagesOf("en");
  const reset = inHours(3);
  const { userData, start } = limitedCodex("open", {
    language: "en",
    appearance: "light",
    resetsAt: reset,
    form: FORM,
  });
  const app = await start();
  const { page } = app;
  try {
    const id = await reachLimit(page, say, LINK, endWords(say, "en", reset));
    await wayOf(page, say("limits.wait", { when: whenOf(reset, "en").short })).click();
    await shown(wayOf(page, say("limits.callOff")));
    moveReset(userData, id, inHours(-0.01));
    await page.evaluate((words) => console.info(words), WAKES);
    await siteCard(page, say, FORM);
  } finally {
    await app.close();
  }
});

void test("the app stayed in the background", neverInFront);
