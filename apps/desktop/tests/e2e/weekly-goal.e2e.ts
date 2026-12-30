// A goal for the week in the real app (DESIGN.md, A goal for the week): off at first, chosen in
// Settings, and counted on Your turn and Find jobs from what the person sent this week.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { FIND_ROUTE } from "../../src/renderer/find/find-route.ts";
import { count } from "../../src/renderer/format.ts";
import { turnRoute } from "../../src/renderer/turn/turn-route.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { THREAD_CHANNELS } from "../../src/shared/threads.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { says } from "./close-steps.ts";
import { ANALYST, keepSent, PLANNER, SENT } from "./follow-ups-steps.ts";
import { holdsAnswer } from "./hold-steps.ts";
import { messagesOf } from "./messages.ts";
import { seedQuestions, turnPage } from "./turn-steps.ts";
import { FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/weekly-goal");
mkdirSync(shots, { recursive: true });

const goalLine = (page: Page) => page.locator("[data-part=week-goal]");
const goTo = (page: Page, route: string) =>
  page.evaluate((to) => {
    location.hash = `#${to}`;
  }, route);

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, a goal for the week counts what was sent and says once it is reached`,
    LIMIT,
    async () => {
      const userData = freshFolder(`weekly-goal-${language}`);
      const ids = await keepSent(userData, [
        [{ ...SENT, status: "in_progress" }, undefined],
        [{ ...PLANNER, status: "in_progress" }, undefined],
        [{ ...ANALYST, status: "in_progress" }, undefined],
      ]);
      const app = await startApp(userData, { language, appearance });
      const { page } = app;
      const say = messagesOf(language);
      const n = (value: number) => count(value, language);
      const picture = (name: string) =>
        page.screenshot({ path: join(shots, `${name}-${language}-${appearance}.png`) });
      const send = (at: number) =>
        page.evaluate(
          (application) => window.applycalm.moveApplication({ application, status: "applied" }),
          ids[at] ?? "",
        );
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await goTo(page, turnRoute());
        await shown(page.locator("[data-part=nothing-waits]"));
        assert.equal(await goalLine(page).count(), 0);

        await send(0);
        await send(1);
        await openSettings(page, "general");
        const choices = page.getByRole("radiogroup", { name: say("settings.goal.label") });
        const three = choices.getByRole("radio", { name: n(3), exact: true });
        await three.click();
        await shown(three.and(page.locator("[data-checked]")));
        await choices.scrollIntoViewIfNeeded();
        await picture("settings");

        const short = goalLine(page).getByText(say("goal.short", { n: n(2), goal: n(3) }));
        await goTo(page, FIND_ROUTE);
        await shown(short);
        await picture("find");
        await goTo(page, turnRoute());
        await shown(short);
        await picture("turn-short");

        await send(2);
        await shown(goalLine(page).getByText(say("goal.reached", { n: n(3) })));
        await picture("turn-reached");

        await seedQuestions(userData);
        // The app hears of them once something of an application changes.
        const renamed = { application: ids[0] ?? "", name: SENT.roleTitle ?? "" };
        await page.evaluate((input) => window.applycalm.renameApplication(input), renamed);
        await shown(
          turnPage(page).getByText(
            say(language === "ar" ? "turn.waits_few" : "turn.waits_other", { n: n(3) }),
          ),
        );
        await shown(goalLine(page));
        await picture("turn-waiting");
      } finally {
        await app.close();
      }
    },
  );

void test("a goal that was not saved says so under its row", LIMIT, async () => {
  const userData = freshFolder("weekly-goal-fails");
  const main = join(import.meta.dirname, "limit-main.ts");
  const app = await startApp(userData, { language: "en", appearance: "light" }, { main });
  const { page } = app;
  const say = messagesOf("en");
  try {
    await openSettings(page, "general");
    await says(page, FAILS + CHANNELS.changeSettings);
    // The main process hears the page's words in their order, so it heard the one before too.
    await holdsAnswer(page, userData, THREAD_CHANNELS.copyText);
    const choices = page.getByRole("radiogroup", { name: say("settings.goal.label") });
    await choices.getByRole("radio", { name: count(5, "en"), exact: true }).click();
    const goal = page.locator("section").filter({ has: choices });
    await shown(goal.getByRole("alert").getByText(say("settings.saveFailed"), { exact: true }));
    await shown(choices.getByRole("radio", { checked: true, name: say("settings.goal.off") }));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
