// The applications of another computer, opened from this one (ARCHITECTURE §8), with two real apps:
// the person adds the other computer by its code, confirms the site and answers the question from
// here, and hears when the connection is lost. The AI is the scripted stand-in. Made-up data only.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts other-computer
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  LIMIT,
  openSettings,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { approveCv, SUMMARY, tabPage, turnsIn } from "./fill-steps.ts";
import { fitCard } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import {
  adds,
  computerWith,
  dialog,
  inside,
  nameOf,
  otherOne,
  part,
} from "./other-computer-steps.ts";
import { HERE, press } from "./phone-steps.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const TO_FORM = { name: "ac_browser_navigate", arguments: { target: { kind: "confirmed-form" } } };

/** The person takes the other computer off this one, which shows nothing of it then. */
async function forgets(page: Page, say: Say): Promise<void> {
  const way = page.getByRole("navigation").getByRole("link", { name: nameOf(say) });
  assert.equal(await way.count(), 1);
  await openSettings(page, "phones");
  const named = say("settings.computer.forgetNamed", { name: inside(say) });
  await page.getByRole("button", { name: named, exact: true }).click();
  const asks = page.getByRole("alertdialog");
  await shown(asks.getByText(say("settings.computer.forgetChanges")));
  await asks.getByRole("button", { name: say("settings.computer.forget"), exact: true }).click();
  await shown(page.getByRole("button", { name: say("settings.computer.enter"), exact: true }));
  assert.equal(await way.count(), 0);
}

interface Both {
  /** The page of the computer that opens the applications, and of the one that holds them. */
  readonly page: Page;
  readonly home: RunningApp;
  readonly say: Say;
}

/** The agent there asks about the site, and the person answers on this computer. */
async function confirmsSite({ page, home, say }: Both): Promise<void> {
  await home.page.goto("applycalm://app/index.html#workspace/new");
  await send(home.page, say, FORM);
  const row = part(page).locator("li[data-application]");
  await shown(row.getByText(say("waiting.site"), { exact: true }), { timeout: STEP_MS });
  // The list of all others is read later, and may not know this one yet.
  const none = say("other.noApplications", { computer: inside(say) });
  assert.equal(await part(page).getByText(none).count(), 0);
  const sign = say("other.needYou_one", { applications: "1", computer: inside(say) });
  await shown(page.getByRole("navigation").getByTitle(sign, { exact: true }));
  await row.getByRole("link").click();
  await shown(part(page).getByText(new URL(FORM).pathname));
  await shown(part(page).getByText(say("other.lookThere", { computer: inside(say) })));
  await press(page, say("site.confirm"));
}

/** The CV is chosen and approved there, and the page here says so. */
async function choosesCv({ page, home, say }: Both): Promise<void> {
  const fit = await fitCard(home.page, say);
  await shown(part(page).getByText(say("other.there.goOn", { computer: inside(say) })));
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(home.page.getByText(SUMMARY), { timeout: STEP_MS });
  await approveCv(home.page, say);
}

/** The agent's question on this computer. */
const question = (page: Page) => part(page).locator("article").filter({ hasText: WHY });
const sends = (page: Page, say: Say) =>
  question(page).getByRole("button", { name: say("question.send") });

/** The other computer closes. The person writes their answer, which can't go until it is back. */
async function awayAndBack({ page, home, say }: Both, folder: string): Promise<RunningApp> {
  await shown(question(page), { timeout: STEP_MS });
  await home.close();
  const away = part(page).getByText(say("other.away", { computer: inside(say) }));
  await shown(away, { timeout: STEP_MS });
  await question(page).getByRole("textbox").fill(ANSWER);
  assert.equal(await sends(page, say).isDisabled(), true);
  // Its page is gone with it, so the turn after the answer opens the form and fills it again.
  const fills = [TO_FORM, ...ASK_TURN.calls.slice(0, -1), ...ANSWERED_TURN.calls.slice(1)];
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns: [{ calls: fills }] })}\n`);
  const back = await startApp(folder, undefined, HERE);
  await press(page, say("other.tryNow"));
  await shown(away, { state: "detached", timeout: STEP_MS });
  return back;
}

/** The answer the person wrote on this computer goes into the form there. */
async function answers({ page, home, say }: Both): Promise<void> {
  assert.equal(await question(page).getByRole("textbox").inputValue(), ANSWER);
  await sends(page, say).click();
  const ready = say("other.there.ready", { computer: inside(say) });
  await shown(part(page).getByText(ready), { timeout: STEP_MS });
  assert.equal(await tabPage(home, FORM).locator("#question_why").inputValue(), ANSWER);
}

/** The person says that they sent the application, which they did on the other computer. */
async function marksApplied(page: Page, say: Say): Promise<void> {
  await press(page, say("workspace.markApplied"));
  const asks = page.getByRole("alertdialog");
  await shown(asks.getByText(say("other.applied.ask")));
  await asks.getByRole("button", { name: say("workspace.markApplied"), exact: true }).click();
  await shown(part(page).getByText(say("other.applied.done", { computer: inside(say) })));
  await page
    .getByRole("navigation")
    .getByRole("link", { name: nameOf(say) })
    .click();
  await shown(part(page).getByText(say("status.applied"), { exact: true }));
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a person goes on with an application of their other computer`,
    LIMIT,
    async () => {
      const name = `other-${language}`;
      const [there, here] = await Promise.all([
        computerWith(name, language, turnsIn(language, FORM, [ASK_TURN, ANSWERED_TURN])),
        otherOne(name, language),
      ]);
      const { say, folder } = there;
      const { page } = here;
      const computer = inside(say);
      let home = there.app;
      try {
        await adds(page, home.page, say, folder);
        await dialog(page, say("settings.computer.done", { computer })).getByRole("link").click();
        await shown(part(page).getByText(say("other.noApplications", { computer })));
        await confirmsSite({ page, home, say });
        await choosesCv({ page, home, say });
        home = await awayAndBack({ page, home, say }, folder);
        await answers({ page, home, say });
        await marksApplied(page, say);
        await forgets(page, say);
        assert.equal(forms.requests.filter(({ submit }) => submit).length, 0);
      } finally {
        await Promise.all([here.close(), home.close()]);
      }
      neverInFront();
    },
  );
