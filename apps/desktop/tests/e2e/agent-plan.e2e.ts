// What the agent schedules for later in the real app (ARCHITECTURE §3.6): the day the person hears
// to follow up, which they can turn back to their usual one, and a word on following the employer,
// which only their press does. The agent is scripted, and a local server stands for the systems
// with public job lists, so no live list is asked for.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts agent-plan
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { daysLong } from "../../src/renderer/format.ts";
import { dayAfter } from "../../src/shared/follow-ups.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { hears, listen } from "./helper-steps.ts";
import { type Heard, standInSystems } from "./job-scout-steps.ts";
import { firstTurnCalls, heard, runsShown, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/agent-plan");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const SIZES = { wide: { width: 1280, height: 860 }, small: { width: 960, height: 640 } } as const;

const DAYS = 21;
const plan = (task: string, when: number | "daily") => ({
  name: "ac_schedule_task",
  arguments: { task, when },
});
/** The fit turn, in which the agent plans both, each once more than it may. */
const PLANS = [plan("follow_up", DAYS), plan("follow_up", 5), plan("scout", "daily")];
const TURNS = [
  IMPORT_TURN,
  { calls: firstTurnCalls(FORM) },
  { calls: [...PLANS, plan("scout", "daily"), ...FIT_TURN.calls] },
];

const linesOf = (page: Page) => page.locator("[data-part=agent-plan]");
const button = (page: Page, name: string) =>
  linesOf(page).getByRole("button", { name, exact: true });
const reminders = (page: Page) =>
  page.evaluate(async () =>
    (await window.applycalm.listApplications()).flatMap(({ followUpOn }) => followUpOn ?? []),
  );

interface Shown {
  readonly page: Page;
  readonly say: Say;
  readonly language: "en" | "ar";
  readonly lists: () => readonly Heard[];
}

/** Both lines, read out once each, and nothing asked of the employer's list yet. */
async function bothLines({ page, say, language, lists }: Shown): Promise<void> {
  const planned = say("feed.plan", { days: daysLong(DAYS, language) });
  await shown(linesOf(page).getByText(planned), { timeout: STEP_MS });
  await shown(linesOf(page).getByText(say("feed.followTip")));
  assert.equal(await linesOf(page).count(), 2);
  await hears(page, planned);
  await hears(page, say("feed.followTip"));
  assert.deepEqual(lists(), []);
  const kinds = (await runsShown(page)).flatMap(({ events }) => events.map(({ kind }) => kind));
  assert.deepEqual(
    kinds.filter((kind) => kind === "followUpPlan" || kind === "followTip"),
    ["followUpPlan", "followTip"],
  );
  for (const [size, box] of Object.entries(SIZES)) {
    await setPageSize(page, box);
    await linesOf(page).first().scrollIntoViewIfNeeded();
    await shown(linesOf(page).first());
    await attachmentShot(page, join(shots, `${language}-${size}.png`));
  }
}

/** The two choices of the first line: the button for each, and what the line says once taken. */
const choices = (say: Say, language: "en" | "ar") => {
  const usual = { days: daysLong(7, language) };
  const planned = { days: daysLong(DAYS, language) };
  return {
    usual: { name: say("feed.planUsual", usual), says: say("feed.planBack", usual) },
    planned: { name: say("feed.planAgain", planned), says: say("feed.plan", planned) },
  };
};

/** The person's press on Follow asks for the employer's list, and the button leads there then. */
async function followed({ page, say, lists }: Shown): Promise<void> {
  await button(page, say("employers.followThis")).click();
  await shown(button(page, say("employers.showFollowed")));
  await shown(linesOf(page).getByText(say("feed.followTipDone")));
  // The list is read after the follow is kept, so the page can be told first.
  await until("read of the employer's list", () => (lists().length === 1 ? true : undefined));
}

for (const [language, appearance, undone] of [
  ["en", "light", false],
  ["ar", "dark", true],
] as const)
  void test(
    `in ${language}, the reminder comes on ${undone ? "the usual day the person took back" : "the day the agent planned"}, and only the person follows the employer`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const systems = await standInSystems();
      const userData = freshFolder(`agent-plan-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: TURNS })}\n`);
      const cues = { APPLYCALM_JOB_SYSTEMS: systems.origin };
      const app = await startApp(userData, { language, appearance }, cues);
      const { page } = app;
      const now = { page, say, language, lists: systems.lists };
      try {
        await listen(page);
        await importCvs(page);
        const link = `${systems.origin}/jobs.eu.lever.co/saltmarsh/s-1`;
        await toFitCard(page, say, { link, form: FORM });
        await bothLines(now);
        assert.equal(heard(userData, "ac_schedule_task").length, 4);
        await followed(now);
        const { usual, planned } = choices(say, language);
        if (undone) {
          await button(page, usual.name).click();
          await shown(linesOf(page).getByText(usual.says));
          await hears(page, usual.says);
          // The same button leads back, and the keyboard is still on it.
          await shown(button(page, planned.name));
          await page.keyboard.press("Enter");
          await shown(linesOf(page).getByText(planned.says));
          await shown(button(page, usual.name));
          await page.keyboard.press("Enter");
          await shown(linesOf(page).getByText(usual.says));
        }
        await setPageSize(page, SIZES.wide);
        await linesOf(page).first().scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${language}-chosen.png`));
        assert.deepEqual(await reminders(page), []);
        const id = shownId(page);
        await page.evaluate(
          (application) => window.applycalm.moveApplication({ application, status: "applied" }),
          id,
        );
        assert.deepEqual(await reminders(page), [dayAfter(new Date(), undone ? 7 : DAYS)]);
        const sent = say("feed.planned", { days: daysLong(DAYS, language) });
        await shown(linesOf(page).getByText(undone ? say("feed.planTookUsual") : sent));
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
