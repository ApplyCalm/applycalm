// The desktop notifications (T3_FEATURES): one tells of a card that waits, its press opens the
// application from any page, several that wait share one, and Settings turns them off. A hidden run writes each to a file, so
// none shows on the owner's screen.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { appWith } from "./fit-steps.ts";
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
import { told, untilTold } from "./notice-steps.ts";
import { HARBOUR, QUARRY, seedQuestions, TALLBIRD, turnPage } from "./turn-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const TURN = { calls: firstTurnCalls(FORM) };

const goTo = (page: Page, hash: string) =>
  page.evaluate((address) => {
    location.hash = address;
  }, hash);

const savedSettings = (userData: string): unknown =>
  JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"));

{
  const say = messagesOf("ar");

  void test(`a notification's press opens its application, in ar`, LIMIT, async () => {
    const userData = freshFolder(`notices-ar`);
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns: [TURN] }));
    const app = await startApp(userData, { language: "ar", appearance: "light" });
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

  void test(`Settings turns the notifications and the hold off, in ar`, LIMIT, async () => {
    const userData = freshFolder(`notices-off-ar`);
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns: [TURN] }));
    const app = await startApp(userData, { language: "ar", appearance: "dark" });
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
      await shown(awake.getByRole("radio", { name: say("settings.keepAwake.off"), checked: true }));
      await goTo(page, "#workspace/new");
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      assert.deepEqual(told(userData), []);
      assert.deepEqual(savedSettings(userData), {
        language: "ar",
        appearance: "dark",
        notices: "off",
        keepAwake: false,
      });
    } finally {
      await app.close();
    }
    assertNoErrorsLogged(userData);
  });
}

void test(
  "several that wait share one notification, whose press opens Your turn",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await appWith("notices-several", "en", [TURN]);
    const { page, userData } = app;
    try {
      const { harbour, quarry, tallbird } = await seedQuestions(userData);
      // The app hears of what another connection wrote once something of the application changes.
      for (const [id, { role }] of [
        [harbour, HARBOUR],
        [quarry, QUARRY],
        [tallbird, TALLBIRD],
      ] as const)
        await page.evaluate((input) => window.applycalm.renameApplication(input), {
          application: String(id),
          name: role,
        });
      await untilTold(userData, 2);
      const about = say("notice.about", { role: HARBOUR.role, company: HARBOUR.company });
      const several = say("frame.signs.needYou_other", { applications: "3" });
      assert.deepEqual(told(userData), [
        { title: say("notice.question"), body: about, sound: false },
        { title: several, body: say("notice.several"), sound: false },
      ]);
      await openSettings(page, "general");
      writeFileSync(join(userData, "notice-press"), "several");
      await shownWhen(page, ({ hash }) => location.hash === hash, { hash: "#applications/turn" });
      await shown(turnPage(page), { timeout: STEP_MS });
      await shown(page.getByRole("heading", { name: say("turn.title"), exact: true }));
    } finally {
      await app.close();
    }
    assertNoErrorsLogged(userData);
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
