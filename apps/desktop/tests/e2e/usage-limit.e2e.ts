// An AI account that runs out in the middle of an application, on a scripted Codex: the feed says
// when the limit resets, the application goes on by itself only once the person says yes, that yes
// outlives a restart, and one whose reset passed while the app was closed waits for a press.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts usage-limit
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { endings, siteCard } from "./job-steps.ts";
import {
  inHours,
  limitedCodex,
  limitShots,
  moveReset,
  reachLimit,
  resetLine,
  timeOf,
  wordsAt,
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

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const) {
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
      const app = await start();
      const { page } = app;
      let id = "";
      try {
        id = await reachLimit(page, say, LINK);
        assert.equal(await resetLine(page).textContent(), wordsAt(say, "resets", reset, language));
        await limitShots(page, shots, `${name}-reached`);
        const wait = page.getByRole("button", { name: say("limits.wait"), exact: true });
        const callOff = page.getByRole("button", { name: say("limits.callOff"), exact: true });
        await wait.click();
        await shown(page.getByText(wordsAt(say, "goesOn", reset, language), { exact: true }));
        await callOff.click();
        await shown(page.getByText(wordsAt(say, "resets", reset, language), { exact: true }));
        await wait.click();
        await shown(callOff);
        await limitShots(page, shots, `${name}-waits`);
      } finally {
        await app.close();
      }
      const again = await restart();
      try {
        await again.page.evaluate((to) => {
          location.hash = `#workspace/${to}`;
        }, id);
        const goesOn = wordsAt(say, "goesOn", reset, language);
        await shown(again.page.getByText(goesOn, { exact: true }), { timeout: STEP_MS });
        assert.deepEqual(await endings(again.page), ["failed: usageLimit"]);
        // The hours go by while the computer sleeps, so the wake tells of it.
        moveReset(userData, id, inHours(-0.01));
        await again.page.evaluate((words) => console.info(words), WAKES);
        await siteCard(again.page, say, FORM);
        assert.equal((await endings(again.page))[0], "failed: usageLimit");
      } finally {
        await again.close();
      }
    },
  );
}

void test(
  "a reset that passed while the app was closed waits for the person's press",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const { userData, start, restart } = limitedCodex("passed", {
      language: "en",
      appearance: "light",
      resetsAt: inHours(3),
      form: FORM,
    });
    const app = await start();
    let id = "";
    try {
      id = await reachLimit(app.page, say, LINK);
      await app.page.getByRole("button", { name: say("limits.wait"), exact: true }).click();
      await shown(app.page.getByRole("button", { name: say("limits.callOff"), exact: true }));
    } finally {
      await app.close();
    }
    moveReset(userData, id, inHours(-1));
    const again = await restart();
    const { page } = again;
    try {
      await page.evaluate((to) => {
        location.hash = `#workspace/${to}`;
      }, id);
      await shown(page.getByText(say("limits.hasReset"), { exact: true }), { timeout: STEP_MS });
      assert.deepEqual(await endings(page), ["failed: usageLimit"]);
      await limitShots(page, shots, "en-light-passed");
      await page.getByRole("button", { name: say("run.continue"), exact: true }).click();
      await siteCard(page, say, FORM);
    } finally {
      await again.close();
    }
  },
);

void test("an application whose page stayed open goes on in it at the reset", LIMIT, async () => {
  const say = messagesOf("en");
  const { userData, start } = limitedCodex("open", {
    language: "en",
    appearance: "light",
    resetsAt: inHours(3),
    form: FORM,
  });
  const app = await start();
  const { page } = app;
  try {
    const id = await reachLimit(page, say, LINK);
    await page.getByRole("button", { name: say("limits.wait"), exact: true }).click();
    await shown(page.getByRole("button", { name: say("limits.callOff"), exact: true }));
    moveReset(userData, id, inHours(-0.01));
    await page.evaluate((words) => console.info(words), WAKES);
    await siteCard(page, say, FORM);
  } finally {
    await app.close();
  }
});

void test("a limit with no time says so, and Snooze stands only beside a time", LIMIT, async () => {
  const say = messagesOf("en");
  const timed = { language: "en", appearance: "light", form: FORM } as const;
  const silent = limitedCodex("silent", { ...timed, resetsAt: undefined });
  const app = await silent.start();
  try {
    const { page } = app;
    await reachLimit(page, say, LINK);
    const name = say("settings.providers.names.codex");
    await shown(page.getByText(say("limits.resetUnknown", { name }), { exact: true }));
    for (const key of ["limits.wait", "limits.snooze"])
      assert.equal(await page.getByRole("button", { name: say(key), exact: true }).count(), 0, key);
    await shown(page.getByRole("button", { name: say("run.tryAgain"), exact: true }));
    await limitShots(page, shots, "en-light-silent");
  } finally {
    await app.close();
  }
  const reset = inHours(3);
  const told = await limitedCodex("snoozed", { ...timed, resetsAt: reset }).start();
  try {
    const { page } = told;
    const id = await reachLimit(page, say, LINK);
    await page.getByRole("button", { name: say("limits.snooze"), exact: true }).click();
    await shownWhen(
      page,
      async ({ application, until }) =>
        (await window.applycalm.listThreadStates()).some(
          (state) => state.applicationId === application && state.snoozedUntil === until,
        ),
      { application: id, until: reset.toISOString() },
    );
  } finally {
    await told.close();
  }
});

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(`Settings shows what Codex told of its limits, in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const reset = inHours(3);
    const { start } = limitedCodex(`settings-${language}`, {
      language,
      appearance,
      resetsAt: reset,
      form: FORM,
    });
    const app = await start();
    const { page } = app;
    const row = page.locator("[data-part=usage-limits]");
    const open = () =>
      page.evaluate(() => {
        location.hash = "#settings/codex";
      });
    try {
      await setPageSize(page, { width: 1280, height: 768 });
      await open();
      const name = say("settings.providers.names.codex");
      await shown(row.getByText(say("limits.noneYet", { name })), { timeout: STEP_MS });
      await page.evaluate(() => {
        location.hash = "#workspace";
      });
      await reachLimit(page, say, LINK);
      await open();
      await shown(row.getByRole("listitem").first(), { timeout: STEP_MS });
      const lines = await row.getByRole("listitem").allTextContents();
      assert.equal(lines.length, 2);
      assert.ok(lines[0]?.includes(timeOf(reset, language)), lines[0]);
      await row.scrollIntoViewIfNeeded();
      await attachmentShot(page, join(shots, `${language}-${appearance}-settings-1280.png`));
      await setPageSize(page, { width: 960, height: 640 });
      await row.scrollIntoViewIfNeeded();
      await attachmentShot(page, join(shots, `${language}-${appearance}-settings-960.png`));
    } finally {
      await app.close();
    }
  });
}

void test("the app stayed in the background", neverInFront);
