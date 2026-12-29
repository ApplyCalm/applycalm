// Clear data of a browser profile in Settings (Next 610): it waits while the agent works in the
// profile, asks first, signs the person out of every site there and closes its pages, and the form
// can be filled again. The AI is the scripted stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts profile-clear
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  browserBar,
  findTab,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { cards, filling, LOOKS, toForm } from "./gone-steps.ts";
import { JOB, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { rowOf } from "./profile-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/profile-clear");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
// Made-up data only (AGENTS.md, rule 8).
const NAME = "First name";
const WORKS = { calls: [toForm, read, type(`${NAME} *`, "Rana")], waits: true };
const FILL = filling(`${NAME} *`, "Rana", true);

interface Run {
  readonly app: RunningApp;
  readonly say: Say;
  readonly picture: (shot: string) => Promise<unknown>;
}

/** What the form's site finds of its own on the computer. */
const savedBySite = (app: RunningApp) =>
  tabPage(app, FORM).evaluate(() => [document.cookie, localStorage.getItem("draft")]);

const opensJob = (app: RunningApp, id: string) =>
  app.page.goto(`applycalm://app/index.html#workspace/${id}`);

/** The row of the first profile in Settings, with its Clear data. */
async function mainRow({ app: { page }, say }: Run) {
  await openSettings(page, "browser");
  const row = rowOf(page, say("settings.profiles.first"));
  const clear = row.getByRole("button", { name: say("settings.profiles.clear"), exact: true });
  await clear.scrollIntoViewIfNeeded();
  return { row, clear };
}

/** While the agent fills the form, a press says so and asks nothing. */
async function whileFilling(run: Run, id: string) {
  const { app, say, picture } = run;
  const { page } = app;
  const { row, clear } = await mainRow(run);
  await clear.click();
  await shown(row.getByText(say("settings.profiles.clearWorking"), { exact: true }));
  await shown(row.getByText(JOB.company));
  assert.equal(await page.getByRole("alertdialog").count(), 0);
  await picture("agent-fills");
  await opensJob(app, id);
  await browserBar(page)
    .getByRole("button", { name: say("browser.takeControl") })
    .click();
  await untilEnded(page, "ended: tookControl");
}

/** The person says no, which changes nothing, then yes. */
async function clears(run: Run) {
  const { app, say, picture } = run;
  const { page } = app;
  const { row, clear } = await mainRow(run);
  const asks = page.getByRole("alertdialog");
  await clear.click();
  await shown(asks.getByText(say("settings.profiles.clearPages"), { exact: true }));
  await shown(asks.getByText(new URL(FORM).hostname, { exact: true }));
  await picture("asks");
  await asks.getByRole("button", { name: say("remove.cancel"), exact: true }).click();
  await shown(asks, { state: "detached" });
  assert.deepEqual(await savedBySite(app), ["session=made-up", "made up"]);
  await clear.click();
  await asks.getByRole("button", { name: say("settings.profiles.clear"), exact: true }).click();
  const name = isolated(say("settings.profiles.first"));
  await shown(page.getByRole("status").getByText(say("settings.profiles.cleared", { name })), {
    timeout: STEP_MS,
  });
  assert.equal(await row.getByRole("alert").count(), 0);
  assert.equal(await clear.evaluate((button) => button === document.activeElement), true);
  assert.equal(findTab(app, FORM), undefined, "the page is still there");
  await picture("cleared");
}

for (const [language, appearance] of LOOKS)
  void test(
    `in ${language}, Clear data waits for the agent, then signs out of every site and closes the pages`,
    LIMIT,
    async () => {
      const userData = freshFolder(`profile-clear-${language}`);
      const turns = turnsIn(language, FORM, [WORKS, FILL]);
      writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
      const app = await startApp(userData, { language, appearance });
      const { page } = app;
      const say = messagesOf(language);
      const picture = (shot: string) =>
        page.screenshot({ path: join(shots, `${language}-${appearance}-${shot}.png`) });
      const run = { app, say, picture };
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await toFill(page, say, FORM, "filled");
        const id = shownId(page);
        await tabPage(app, FORM).evaluate(() => {
          document.cookie = "session=made-up; max-age=3600";
          localStorage.setItem("draft", "made up");
        });
        await whileFilling(run, id);
        await clears(run);
        await opensJob(app, id);
        const bar = browserBar(page);
        await shown(bar.getByText(say("browser.closedRefill"), { exact: true }));
        await picture("closed");
        await bar.getByRole("button", { name: say("browser.handBack") }).click();
        await shown(cards(page, say).getByText(say("status.ready"), { exact: true }), {
          timeout: STEP_MS,
        });
        assert.equal(await tabPage(app, FORM).getByLabel(NAME).first().inputValue(), "Rana");
        assert.deepEqual(await savedBySite(app), ["", null]);
        assert.equal(forms.requests.filter(({ submit }) => submit).length, 0);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
