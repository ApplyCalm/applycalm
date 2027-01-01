// What else the page can say of a usage limit, on a scripted Codex: a reset on another day, a
// snooze until it, a yes that ends early or is refused, a limit with no time, the limits in
// Settings and a CV import that met one (the journey itself is in usage-limit.e2e.ts).
//   bun apps/desktop/scripts/build.ts --test, then
//   bun apps/desktop/scripts/e2e.ts usage-limit-states
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { type AccountLimits, LIMIT_CHANNELS } from "../../src/shared/limits.ts";
import { THREAD_CHANNELS } from "../../src/shared/threads.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, providerRootOf, shown, STEP_MS, watchFront } from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import {
  endWords,
  inHours,
  keysOn,
  limitedCodex,
  limitShots,
  nextLine,
  reachLimit,
  roomAsWrapped,
  SAID,
  signOutDefault,
  wayOf,
  whenOf,
} from "./limit-steps.ts";
import { messagesOf } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { until as untilIt } from "./until.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/usage-limit-states");
rmSync(shots, { recursive: true, force: true });
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;

const fails = (page: Page, channel: string) =>
  page.evaluate((words) => console.info(words), `${FAILS}${channel}`);

/** Gives each call on `channel` a made-up `answer` from now on, or none that ever comes. */
const answers = (page: Page, channel: string, answer?: readonly AccountLimits[]) =>
  page.evaluate((words) => console.info(words), `${ANSWERS}${JSON.stringify({ channel, answer })}`);

/** The limits of an account whose tool tells of one at a time, as Claude Code does. */
async function toldApart(page: Page, reset: Date) {
  const windows = [
    { minutes: 300, usedPercent: 99.6, resetsAt: reset.toISOString(), heardAt: inHours(0) },
    {
      minutes: 10_080,
      usedPercent: 41,
      resetsAt: inHours(80).toISOString(),
      heardAt: inHours(-30),
    },
  ].map((window) => ({ ...window, heardAt: window.heardAt.toISOString() }));
  await answers(page, LIMIT_CHANNELS.get, [{ provider: "codex", account: null, windows }]);
  return windows;
}

const untilSnoozed = (page: Page, application: string, end: string) =>
  untilIt("snooze of the application", async () => {
    const states = await page.evaluate(() => window.applycalm.listThreadStates());
    const its = states.find(({ applicationId }) => applicationId === application);
    return its?.snoozedUntil === end || undefined;
  });

const arabic = messagesOf("ar");
const ARABIC = { language: "ar", appearance: "dark", form: FORM } as const;

for (const [language, appearance] of LOOKS) {
  const name = `${language}-${appearance}`;
  const say = messagesOf(language);
  const looks = { language, appearance, form: FORM } as const;

  void test(`a reset on another day is told by its day (${name})`, LIMIT, async () => {
    const reset = inHours(60);
    const app = await limitedCodex(`day-${name}`, { ...looks, resetsAt: reset }).start();
    const { page } = app;
    const { when, short, until, point } = whenOf(reset, language);
    try {
      const id = await reachLimit(page, say, LINK, endWords(say, language, reset));
      await limitShots(page, shots, `${name}-other-day`);
      assert.ok((await roomAsWrapped(wayOf(page, say("limits.wait", { when: short })))) >= 4);
      await wayOf(page, say("limits.snooze", { until })).click();
      const rests = page.getByText(say("limits.snoozed", { until }), { exact: true });
      await shown(rests);
      const wake = say("limits.wake");
      await keysOn(page, wake);
      await untilSnoozed(page, id, reset.toISOString());
      await limitShots(page, shots, `${name}-snoozed`);
      await wayOf(page, wake).click();
      await shown(wayOf(page, say("limits.snooze", { until })));
      await wayOf(page, say("limits.wait", { when: short })).click();
      await shown(nextLine(page, say("limits.goesOn", { when })));
      await shown(wayOf(page, say("limits.callOff")));
      await limitShots(page, shots, `${name}-other-day-waits`);
      // Another account may sign in next, and the yes was for this one.
      await signOutDefault(page);
      await shown(nextLine(page, say("limits.lapsed", { point })), { timeout: STEP_MS });
      await limitShots(page, shots, `${name}-ended-early`);
    } finally {
      await app.close();
    }
  });

  void test(`Settings shows what each tool told of its limits (${name})`, LIMIT, async () => {
    const reset = inHours(3);
    const codex = limitedCodex(`settings-${name}`, { ...looks, resetsAt: reset });
    const bin = join(providerRootOf(codex.userData), "bin");
    mkdirSync(bin, { recursive: true });
    plantCli(bin, "grok");
    const app = await codex.start();
    const { page } = app;
    const row = page.locator("[data-part=usage-limits]");
    const told = (key: string, provider: "codex" | "grok") =>
      row.getByText(say(key, { name: say(`settings.providers.names.${provider}`) }));
    try {
      await goTo(page, "#settings/codex");
      await shown(told("limits.noneYet", "codex"), { timeout: STEP_MS });
      await limitShots(page, shots, `${name}-settings-empty`, row);
      await goTo(page, "#settings/grok");
      await shown(told("limits.untold", "grok"), { timeout: STEP_MS });
      await limitShots(page, shots, `${name}-settings-untold`, row);
      await goTo(page, "#workspace");
      await reachLimit(page, say, LINK, endWords(say, language, reset));
      await goTo(page, "#settings/codex");
      const lines = row.getByRole("listitem");
      await shown(lines.first(), { timeout: STEP_MS });
      assert.equal(await lines.count(), 2);
      const { when } = whenOf(reset, language);
      await shown(lines.first().getByText(say("limits.reached"), { exact: true }));
      await shown(lines.first().getByText(say("limits.windowResets", { when })));
      await limitShots(page, shots, `${name}-settings`, row);
      const away = async () => {
        await goTo(page, "#applications");
        await shown(page.locator("[data-screen=applications]"));
      };
      // The limits were of the account that signed out, and none of the one that signs in next.
      await signOutDefault(page);
      await away();
      writeFileSync(join(codex.home, "test-login"), "chatgpt");
      await goTo(page, "#settings/codex");
      await shown(told("limits.noneYet", "codex"), { timeout: STEP_MS });
      const windows = await toldApart(page, reset);
      await away();
      await goTo(page, "#settings/codex");
      for (const [place, { heardAt }] of windows.entries()) {
        const { point } = whenOf(new Date(heardAt), language);
        await shown(lines.nth(place).getByText(say("limits.asOfEach", { point })));
      }
      assert.equal(await row.getByText(say("limits.reached")).count(), 0);
      await limitShots(page, shots, `${name}-settings-apart`, row);
      await fails(page, LIMIT_CHANNELS.get);
      await away();
      await goTo(page, "#settings/codex");
      await shown(row.getByText(say("limits.readFailed")), { timeout: STEP_MS });
      await limitShots(page, shots, `${name}-settings-failed`, row);
    } finally {
      await app.close();
    }
  });
}

void test("a yes that can't hold is refused in words (ar-dark)", LIMIT, async () => {
  const reset = inHours(3);
  const codex = limitedCodex("refused-ar-dark", { ...ARABIC, resetsAt: reset });
  const app = await codex.start();
  const { page } = app;
  const { short, until, point } = whenOf(reset, "ar");
  try {
    await reachLimit(page, arabic, LINK, endWords(arabic, "ar", reset));
    // Someone signs in with Codex itself, which the page knows nothing of.
    writeFileSync(join(codex.home, "auth.json"), "{}");
    const goOn = arabic("limits.wait", { when: short });
    await wayOf(page, goOn).click();
    await shown(page.getByRole("alert").getByText(arabic("limits.notWaiting", { point })));
    assert.equal(await wayOf(page, goOn).count(), 0);
    const snooze = arabic("limits.snooze", { until });
    await keysOn(page, snooze);
    await limitShots(page, shots, "ar-dark-refused");
    await fails(page, THREAD_CHANNELS.setSnoozed);
    await wayOf(page, snooze).click();
    await shown(page.getByRole("alert").getByText(arabic("limits.notSaved")));
    await shown(wayOf(page, snooze));
    await limitShots(page, shots, "ar-dark-not-saved");
    // While a press is saved, no other button there takes one.
    const agents = page
      .locator("[data-part=limit-ways]")
      .getByRole("button", { name: arabic("run.fix.agent"), exact: true });
    await shown(agents.and(page.locator(":not([aria-disabled=true])")));
    await answers(page, THREAD_CHANNELS.setSnoozed);
    await wayOf(page, snooze).click();
    await shown(agents.and(page.locator("[aria-disabled=true]")));
    await agents.dispatchEvent("click");
    assert.equal(await page.locator("[data-part=agent-picker][aria-expanded=true]").count(), 0);
  } finally {
    await app.close();
  }
});

void test("a limit with no time says so in the agent's words (ar-dark)", LIMIT, async () => {
  const app = await limitedCodex("silent-ar-dark", { ...ARABIC, resetsAt: undefined }).start();
  const { page } = app;
  try {
    await reachLimit(page, arabic, LINK, endWords(arabic, "ar", undefined));
    await shown(page.getByText(SAID, { exact: true }));
    const codex = arabic("settings.providers.names.codex");
    await shown(nextLine(page, arabic("limits.resetUnknown", { name: codex })));
    assert.equal(await page.locator("[data-act]").count(), 0);
    await shown(wayOf(page, arabic("run.tryAgain")));
    await limitShots(page, shots, "ar-dark-silent");
  } finally {
    await app.close();
  }
});

void test("a CV import that met a limit says when to try again (ar-dark)", LIMIT, async () => {
  const reset = inHours(3);
  const app = await limitedCodex("import-ar-dark", { ...ARABIC, resetsAt: reset }).start();
  const { page } = app;
  try {
    await goTo(page, "#cv/import");
    await shown(page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
    await dropFile(page, "rana.pdf");
    await shown(page.getByText(arabic("import.read"), { exact: true }), { timeout: STEP_MS });
    await page.getByRole("button", { name: arabic("import.find") }).click();
    const { when } = whenOf(reset, "ar");
    const words = page.getByText(arabic("import.refused.usageLimitAt", { when }), { exact: true });
    await shown(words, { timeout: STEP_MS });
    await limitShots(page, shots, "ar-dark-import", words);
  } finally {
    await app.close();
  }
});

void test("the app stayed in the background", neverInFront);
