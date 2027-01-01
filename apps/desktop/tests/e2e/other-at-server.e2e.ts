// A second computer on another network opens the applications of the first one through a stand-in of
// ApplyCalm's own server (ARCHITECTURE §8), with two real apps: they pair at home, the person turns
// the way on, the first one is on no network the second could reach, and Off cuts the second one
// off. Another test has a second computer that is too old for the server. The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts other-at-server
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { MEET_CLOSED } from "@applycalm/server-contract/meeting";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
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
  DESK,
  dialog,
  INSIDE,
  STUDIO,
  otherOne,
  part,
  starts,
} from "./other-computer-steps.ts";
import { until } from "./until.ts";
import { awayChoice, phoneRow, press, serverOfTest } from "./phone-steps.ts";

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
  const row = phoneRow(home, DESK);
  await shown(row.getByText(say("settings.phones.here")));
  await awayChoice(home, say, "on").click();
  await shown(row.getByText(say("settings.phones.awayReady")));
  await awayChoice(home, say, "on").scrollIntoViewIfNeeded();
  await keep(home, `first-switch-${language}`);
  await row.scrollIntoViewIfNeeded();
  await keep(home, `first-row-${language}`);
}

/** The second computer says that the first one is gone, and what to check, on both its pages. */
async function saysAway(page: Page, helps: readonly string[], name: string): Promise<void> {
  await shown(part(page).getByText(helps[0] ?? ""), { timeout: STEP_MS });
  await keep(page, `${name}-page`);
  await openSettings(page, "phones");
  for (const help of helps) await shown(settings(page).getByText(help));
  await settings(page)
    .getByText(helps.at(-1) ?? "")
    .scrollIntoViewIfNeeded();
  await keep(page, `${name}-settings`);
}

/** The person asks for another try, and both pages say that it goes on. */
async function connects(page: Page, say: Say, language: string): Promise<void> {
  const words = say("other.calling", { computer: INSIDE });
  await settings(page)
    .getByRole("button", { name: say("other.tryNow") })
    .click();
  await shown(settings(page).getByText(words));
  await keep(page, `connecting-${language}-settings`);
  await page.goto("applycalm://app/index.html#other");
  await shown(part(page).getByText(words));
  await shown(part(page).getByText(say("other.noApplicationsBefore", { computer: INSIDE })));
  await keep(page, `connecting-${language}-page`);
  await openSettings(page, "phones");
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

/** The second computer calls the first one once more, at each way it has, and finds nobody. */
async function callsOnce(page: Page): Promise<void> {
  await page.evaluate(() => window.applycalm.callComputerAgain());
  await until("the end of the call", async () => {
    const view = await page.evaluate(() => window.applycalm.getOtherComputer());
    return (view.state === "paired" && view.connection === "away") || undefined;
  });
}

const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;
type Look = (typeof LOOKS)[number];

/** Two computers at home that know the server, with the way through it on at the first one. */
async function bothAtHome(name: string, [language, appearance]: Look, address: string) {
  const server = { APPLYCALM_SERVER: address };
  const turns = turnsIn(language, FORM, []);
  const [there, here] = await Promise.all([
    computerWith(name, language, turns, { appearance, server }),
    otherOne(name, language, { appearance, server }),
  ]);
  const { say, folder } = there;
  const { page } = here;
  const close = () => Promise.all([here.close(), there.app.close()]);
  try {
    const size = { width: 1280, height: 900 };
    await Promise.all([setPageSize(page, size), setPageSize(there.app.page, size)]);
    await openSettings(page, "phones");
    await shown(settings(page).getByText(say("settings.computer.needsServer")));
    await keep(page, `${name}-add`);
    await adds(page, there.app.page, say, folder);
    const done = say("settings.computer.done", { computer: INSIDE });
    await dialog(page, done).getByRole("link").click();
    await turnsOn(there.app.page, say, name);
  } catch (error) {
    await close();
    throw error;
  }
  /** The first one starts again, on no network that the other one could find it on. */
  const again = () => {
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns: turns.slice(1) })}\n`);
    return startApp(folder, undefined, { ...server, APPLYCALM_COMPUTER_NAME: STUDIO });
  };
  return { home: there.app, here, page, say, again };
}

for (const look of LOOKS)
  void test(
    `in ${look[0]}, a person away from home goes on with an application of their other computer, until Off`,
    LIMIT,
    async () => {
      const [language] = look;
      const place = await serverOfTest();
      const { here, page, say, again, ...first } = await bothAtHome(
        `away-${language}`,
        look,
        place.address,
      );
      let home: RunningApp = first.home;
      try {
        place.keepsPhones();
        await home.close();
        const named = { computer: INSIDE };
        const helps = [say("other.awayHelpServer", named), say("other.awayHelpServerFar", named)];
        await saysAway(page, helps, `away-${language}`);
        await connects(page, say, language);

        home = await again();
        await shown(settings(page).getByText(say("settings.computer.throughServer")), {
          timeout: STEP_MS,
        });
        await keep(page, `through-${language}`);
        await settings(page)
          .getByRole("link", { name: say("settings.computer.open") })
          .click();
        await confirmsSite({ page, home, say });
        await keep(page, `application-${language}`);

        await openSettings(home.page, "phones");
        const connected = phoneRow(home.page, DESK).getByText(say("settings.phones.here"));
        await shown(connected);
        await awayChoice(home.page, say, "off").click();
        await shown(connected, { state: "detached" });
        // It heard of the Off, so it has no key any more and calls no server.
        await saysAway(page, [say("other.awayHelpNotYet", named)], `no-key-${language}`);
        const came = place.came();
        await callsOnce(page);
        assert.deepEqual([place.waiting(), place.came()], [0, came]);
        assert.equal(forms.requests.filter(({ submit }) => submit).length, 0);
      } finally {
        await Promise.all([here.close(), home.close()]);
      }
    },
  );

for (const look of LOOKS)
  void test(
    `in ${look[0]}, a second computer that is too old for the server leads to its updates`,
    LIMIT,
    async () => {
      const [language] = look;
      const place = await serverOfTest();
      const { home, here, page, say } = await bothAtHome(`old-${language}`, look, place.address);
      try {
        place.refuse(MEET_CLOSED.tooOld);
        await home.close();
        await saysAway(page, [say("other.awayHelpOld")], `old-${language}`);
        await shown(settings(page).getByRole("link", { name: say("other.openAbout") }));
      } finally {
        await Promise.all([here.close(), home.close()]);
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
