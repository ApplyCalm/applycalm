// The desktop notifications (T3_FEATURES): one tells of a card that waits, its press opens the
// application from any page, and Settings turns them off. A hidden run writes each to a file, so
// none shows on the owner's screen.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  assertNoErrorsLogged,
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const TURN = { calls: firstTurnCalls(FORM) };

/** What the hidden run's notifications said so far. */
function told(userData: string): unknown[] {
  const file = join(userData, "notices.jsonl");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.flatMap((line): unknown[] => (line === "" ? [] : [JSON.parse(line)]));
}

/** Resolves once the hidden run told of `count` things, with no fixed wait. */
async function untilTold(userData: string, count: number): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while (told(userData).length < count) {
    if (Date.now() > deadline) throw new Error(`Never told of ${String(count)}`);
    await setImmediate();
  }
}

const goTo = (page: Page, hash: string) =>
  page.evaluate((address) => {
    location.hash = address;
  }, hash);

const savedSettings = (userData: string): unknown =>
  JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"));

for (const language of ["en", "ar"] as const satisfies readonly Language[]) {
  const say = messagesOf(language);

  void test(`a notification's press opens its application, in ${language}`, LIMIT, async () => {
    const userData = freshFolder(`notices-${language}`);
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns: [TURN] }));
    const app = await startApp(userData, { language, appearance: "light" });
    try {
      const { page } = app;
      await send(page, say, LINK);
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      const id = shownId(page);
      await goTo(page, "#applications");
      await untilTold(userData, 1);
      const about = say("notice.about", { role: JOB.role, company: JOB.company });
      const notice = { title: say("notice.site"), body: about, sound: false };
      assert.deepEqual(told(userData), [notice]);
      await openSettings(page, "general");
      writeFileSync(join(userData, "notice-press"), id);
      await shownWhen(page, ({ hash }) => location.hash === hash, { hash: `#workspace/${id}` });
      await siteCard(page, say, FORM);
      assert.deepEqual(told(userData), [notice]);
    } finally {
      await app.close();
    }
    assertNoErrorsLogged(userData);
  });

  void test(
    `Settings turns the notifications and the hold off, in ${language}`,
    LIMIT,
    async () => {
      const userData = freshFolder(`notices-off-${language}`);
      writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns: [TURN] }));
      const app = await startApp(userData, { language, appearance: "dark" });
      try {
        const { page } = app;
        await openSettings(page, "general");
        const notices = page.getByRole("radiogroup", { name: say("settings.notices.label") });
        const awake = page.getByRole("radiogroup", { name: say("settings.keepAwake.label") });
        const banner = notices.getByRole("radio", { name: say("settings.notices.banner") });
        await shown(banner);
        assert.equal(await banner.getAttribute("aria-checked"), "true");
        await notices.getByRole("radio", { name: say("settings.notices.off") }).click();
        await awake.getByRole("radio", { name: say("settings.keepAwake.off") }).click();
        await shown(
          awake.getByRole("radio", { name: say("settings.keepAwake.off"), checked: true }),
        );
        await goTo(page, "#workspace/new");
        await send(page, say, LINK);
        await siteCard(page, say, FORM);
        assert.deepEqual(told(userData), []);
        assert.deepEqual(savedSettings(userData), {
          language,
          appearance: "dark",
          notices: "off",
          keepAwake: false,
        });
      } finally {
        await app.close();
      }
      assertNoErrorsLogged(userData);
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
