// A second computer on another network opens the applications of the first one through a stand-in of
// ApplyCalm's own server (ARCHITECTURE §8), with two real apps: they pair at home, the person turns
// the way on, the first one is on no network the second could reach, and Off cuts the second one
// off. The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts other-at-server
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { MEET_CLOSED } from "@applycalm/server-contract/meeting";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { meetingPlace } from "../meeting-place.ts";
import {
  fakeHarnessFile,
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { turnsIn } from "./fill-steps.ts";
import { REASONS } from "./fit-steps.ts";
import type { Say } from "./messages.ts";
import {
  adds,
  type Both,
  computerWith,
  dialog,
  inside,
  nameOf,
  otherOne,
  part,
  starts,
} from "./other-computer-steps.ts";
import { awayChoice, phoneRow, press } from "./phone-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");

const shots = join(import.meta.dirname, "../../dist/e2e/other-at-server");
mkdirSync(shots, { recursive: true });
/** Keeps a picture of the window for whoever reads this run. */
const keep = (page: Page, name: string) => page.screenshot({ path: join(shots, `${name}.png`) });

const settings = (page: Page) => page.locator("[data-section=phones]");

/** The person turns the way on at the computer with the applications, and the other one, which is
 * still at home, gets its key. */
async function turnsOn(home: Page, say: Say, language: string): Promise<void> {
  const row = phoneRow(home, nameOf(say));
  await shown(row.getByText(say("settings.phones.here")));
  await awayChoice(home, say, "on").click();
  await shown(row.getByText(say("settings.phones.awayReady")));
  await awayChoice(home, say, "on").scrollIntoViewIfNeeded();
  await keep(home, `first-switch-${language}`);
  await row.scrollIntoViewIfNeeded();
  await keep(home, `first-row-${language}`);
}

/** The second computer says that the first one is gone, and what to check, on both its pages. */
async function saysAway(page: Page, help: string, name: string): Promise<void> {
  await shown(part(page).getByText(help), { timeout: STEP_MS });
  await keep(page, `${name}-page`);
  await openSettings(page, "phones");
  const words = settings(page).getByText(help);
  await shown(words);
  await words.scrollIntoViewIfNeeded();
  await keep(page, `${name}-settings`);
}

/** The agent there asks about the site. The person confirms it here, and the agent goes on. */
async function confirmsSite(both: Both): Promise<void> {
  const { page, say } = both;
  const row = await starts(both, FORM);
  await row.getByRole("link").click();
  await shown(part(page).getByText(new URL(FORM).pathname));
  await press(page, say("site.confirm"));
  await shown(part(page).getByText(REASONS[0] ?? ""), { timeout: STEP_MS });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, a person away from home goes on with an application of their other computer, until Off`,
    LIMIT,
    async () => {
      const name = `other-server-${language}`;
      const place = await meetingPlace();
      const server = { APPLYCALM_SERVER: place.address };
      const turns = turnsIn(language, FORM, []);
      const [there, here] = await Promise.all([
        computerWith(name, language, turns, { appearance, server }),
        otherOne(name, language, { appearance, server }),
      ]);
      const { say, folder } = there;
      const { page } = here;
      let home: RunningApp = there.app;
      try {
        const size = { width: 1280, height: 900 };
        await Promise.all([setPageSize(page, size), setPageSize(home.page, size)]);
        await adds(page, home.page, say, folder);
        const done = say("settings.computer.done", { computer: inside(say) });
        await dialog(page, done).getByRole("link").click();
        await turnsOn(home.page, say, language);
        await home.close();
        await saysAway(page, say("other.awayHelpServer"), `away-${language}`);

        // It starts again on no network that the other one could find it on.
        writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns: turns.slice(1) })}\n`);
        home = await startApp(folder, undefined, server);
        const through = settings(page).getByText(say("settings.computer.throughServer"));
        await shown(through, { timeout: STEP_MS });
        await through.scrollIntoViewIfNeeded();
        await keep(page, `through-${language}`);
        await settings(page)
          .getByRole("link", { name: say("settings.computer.open") })
          .click();
        await confirmsSite({ page, home, say });
        await keep(page, `application-${language}`);

        // The server takes this version no more as it calls again, which it says with its updates.
        place.refuse(MEET_CLOSED.tooOld);
        await openSettings(home.page, "phones");
        await shown(phoneRow(home.page, nameOf(say)).getByText(say("settings.phones.here")));
        await awayChoice(home.page, say, "off").click();
        await saysAway(page, say("other.awayHelpOld"), `old-${language}`);
        await shown(settings(page).getByRole("link", { name: say("other.openAbout") }));
        const row = phoneRow(home.page, nameOf(say));
        await shown(row.getByText(say("settings.phones.here")), { state: "detached" });
        assert.equal(place.waiting(), 0);
        assert.equal(forms.requests.filter(({ submit }) => submit).length, 0);
      } finally {
        await Promise.all([here.close(), home.close()]);
        await place.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
