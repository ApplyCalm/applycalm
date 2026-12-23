// The screens of follow-up reminders in the real app (DESIGN.md, A follow-up reminder): the mark of
// a due one in both kinds of row, the record's line, the row menu's commands and the setting.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { longDay } from "../../src/renderer/format.ts";
import { dayAfter, dueAt } from "../../src/shared/follow-ups.ts";
import {
  assertNoErrorsLogged,
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { ANALYST, inDays, keepSent, PLANNER, SENT } from "./follow-ups-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/follow-ups");
mkdirSync(shots, { recursive: true });

const main = (page: Page) => page.locator("main");
const row = (page: Page, role: string) =>
  main(page).getByRole("link", { name: new RegExp(role, "u") });
const line = (page: Page, say: Say) =>
  page.locator("[data-part=record]").getByRole("group", { name: say("followUp.name") });
const press = (page: Page, say: Say, words: string) =>
  line(page, say)
    .getByRole("button", { name: say(words, { days: "" }).trim() })
    .click();
const reminderOf = (page: Page, id: string) =>
  page.evaluate(
    async (key) =>
      (await window.applycalm.listApplications()).find((one) => one.id === key)?.followUpOn,
    id,
  );
const waitsFor = (page: Page, say: Say, day: string, language: "en" | "ar") =>
  shown(line(page, say).getByText(say("followUp.on", { day: longDay(dueAt(day), language) })));

interface Looking {
  readonly page: Page;
  readonly say: Say;
  readonly language: "en" | "ar";
  readonly picture: (name: string) => Promise<unknown>;
}

/** The rows of the page and of the sidebar's search say which application waits for a follow-up. */
async function rows({ page, say, picture }: Looking) {
  const due = say("followUp.due");
  await page.evaluate(() => {
    location.hash = "#applications";
  });
  await shown(main(page).getByRole("link", { name: new RegExp(`Frontend.*${due}`, "u") }));
  assert.equal(await main(page).locator("[data-follow-up]").count(), 1);
  const sidebar = page.locator("[data-part=sidebar-dock]");
  await sidebar.getByRole("searchbox", { name: say("frame.searchLabel") }).fill("a");
  await shown(sidebar.getByRole("link", { name: new RegExp(`Frontend.*${due}`, "u") }));
  assert.equal(await sidebar.locator("[data-follow-up]").count(), 1);
  await picture("rows");
}

/** The record puts a due reminder off, moves it, removes it and sets a new one. */
async function record({ page, say, language, picture }: Looking, id: string) {
  await row(page, "Frontend Engineer").click();
  await shown(line(page, say).getByText(say("followUp.due")));
  await picture("record-due");
  await setPageSize(page, { width: 960, height: 640 });
  await shown(line(page, say));
  await picture("record-due-smallest");
  await setPageSize(page, { width: 1280, height: 800 });
  await press(page, say, "followUp.later");
  await waitsFor(page, say, inDays(3), language);
  await shown(main(page).locator("[data-follow-up]"), { state: "detached" });
  await picture("record-set");
  await line(page, say)
    .getByRole("combobox", { name: say("followUp.change") })
    .click();
  await shown(page.getByRole("option", { name: say("record.snoozeWeek") }));
  await picture("record-days");
  await page.getByRole("option", { name: say("record.snoozeWeek") }).click();
  await waitsFor(page, say, inDays(7), language);
  await press(page, say, "followUp.remove");
  const set = line(page, say).getByRole("combobox", { name: say("followUp.set") });
  await shown(set);
  assert.equal(await reminderOf(page, id), undefined);
  await picture("record-none");
  await set.click();
  await page.getByRole("option", { name: say("record.snoozeTomorrow") }).click();
  await waitsFor(page, say, inDays(1), language);
}

/** The sidebar row's menu ends a due reminder, and an application past Applied has no line. */
async function menu({ page, say, picture }: Looking, id: string) {
  const found = page.locator("[data-part=sidebar-dock]").getByRole("link", { name: /Planner/u });
  await found.click({ button: "right" });
  const option = (words: string) =>
    page.getByRole("dialog").getByRole("option", { name: say(words), exact: true });
  await shown(option("followUp.done"));
  await picture("menu");
  await option("followUp.done").click();
  await shown(found.locator("[data-follow-up]"), { state: "detached" });
  assert.equal(await reminderOf(page, id), undefined);
}

/** Off gives an application sent afterwards no reminder, and 14 days gives it that many. */
async function setting({ page, say, picture }: Looking, [first, second]: readonly string[]) {
  const send = async (application: string | undefined) => {
    assert.ok(application !== undefined);
    await page.evaluate(async (key) => {
      await window.applycalm.moveApplication({ application: key, status: "interview" });
      await window.applycalm.moveApplication({ application: key, status: "applied" });
    }, application);
    return reminderOf(page, application);
  };
  await openSettings(page, "general");
  const choices = page.getByRole("radiogroup", { name: say("settings.followUp.label") });
  await shown(choices);
  await choices.scrollIntoViewIfNeeded();
  await picture("settings");
  // The page shows a choice once the main process saved it.
  const choose = async (choice: Locator) => {
    await choice.click();
    await shown(choice.and(page.locator("[data-checked]")));
  };
  await choose(choices.getByRole("radio", { name: say("settings.followUp.off") }));
  assert.equal(await send(first), undefined);
  await choose(choices.getByRole("radio").nth(2));
  assert.equal(await send(second), dayAfter(new Date(), 14));
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `in ${language} ${appearance}, a due reminder shows in every row, and its record, menu and setting change it`,
      LIMIT,
      async () => {
        const userData = freshFolder(`follow-ups-screens-${language}-${appearance}`);
        const [sent = "", planner = "", analyst = ""] = await keepSent(userData, [
          [SENT, inDays(-1)],
          [PLANNER, inDays(20)],
          [ANALYST, undefined],
        ]);
        const app = await startApp(userData, { language, appearance });
        const { page } = app;
        const say = messagesOf(language);
        const picture = (name: string) =>
          page.screenshot({ path: join(shots, `${name}-${language}-${appearance}.png`) });
        const looking: Looking = { page, say, language, picture };
        try {
          await setPageSize(page, { width: 1280, height: 800 });
          await rows(looking);
          await record(looking, sent);
          await page.evaluate(
            ([application, day]) => window.applycalm.setFollowUp({ application, day }),
            [planner, inDays(-2)] as const,
          );
          await menu(looking, planner);
          await page.evaluate(
            (application) => window.applycalm.moveApplication({ application, status: "interview" }),
            sent,
          );
          await shown(line(page, say), { state: "detached" });
          await setting(looking, [planner, analyst]);
        } finally {
          await app.close();
        }
        assertNoErrorsLogged(userData);
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
