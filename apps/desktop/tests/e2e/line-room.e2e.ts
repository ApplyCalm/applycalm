// What makes room once as many pages wait for the person as the memory of the computer allows
// (ARCHITECTURE §4.1). The test plays a computer that keeps eight beside those at work.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts line-room
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { handoff, tabPage } from "./fill-steps.ts";
import { type appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard, toldTasks } from "./job-steps.ts";
import {
  emptyPane,
  lineOf,
  notice,
  openFrom,
  plain,
  reasons,
  sendNew,
  untilLine,
} from "./line-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/line-room");
mkdirSync(shots, { recursive: true });
const looks = [
  ["en", "light"],
  ["ar", "dark"],
] as const;

// Made-up data only (AGENTS.md, rule 8).
const OTHER_FORM = `${forms.pageUrl("greenhouse")}?other`;
const linkOf = (name: string) => `${forms.pageUrl("employer")}?${name}`;
/** A link as the line shows it until the agent reads the job. */
const shortOf = (name: string) => linkOf(name).replace("http://", "");

/** The first turn of the last job, which ends as it asks about the site of the form. */
const LAST_TURN = {
  calls: firstTurnCalls(OTHER_FORM).map((call) =>
    call.name === "ac_job_record"
      ? { ...call, arguments: { ...JOB, company: "Gorse Tea", role: "Buyer" } }
      : call,
  ),
};

// A page the agent handed over waits for the person as a filled form does, and is quicker to get to.
const TABS = ["alder", "birch", "cedar", "dune", "elm", "fir", "hazel", "iris", "juniper"];
/** The memory of a computer that keeps eight such pages beside the ones at work (kept-limit.ts). */
const MEMORY = 5_000 * 1024 * 1024;

/** Why there is no room while `pages` pages wait. */
const noRoom = (language: "en" | "ar", say: Say, pages: number) =>
  say(language === "en" ? "line.noRoom_other" : "line.noRoom_few", { pages: String(pages) });

/** Waits until `count` turns began and the agent works on `running`, or on none. */
const untilAt = (
  { page, userData }: Awaited<ReturnType<typeof appWith>>,
  count: number,
  running?: string,
) =>
  until(`${count} turns`, async () => {
    const line = await page.evaluate(() => window.applycalm.getLine());
    return line.running[0] === running && toldTasks(userData).length === count ? true : undefined;
  });

/** Names each application that holds a page `within`, with a link: the first few, then all of them. */
async function namesHolders(language: "en" | "ar", say: Say, within: Locator) {
  const holders = within.locator("[data-part=room-holders]");
  const links = holders.getByRole("link");
  assert.deepEqual(await links.allTextContents(), TABS.slice(0, 6).map(shortOf));
  const all = holders.getByRole("button");
  const key = language === "en" ? "line.allHolders_other" : "line.allHolders_few";
  assert.equal(plain(await all.innerText()), say(key, { n: String(TABS.length) }));
  await all.press("Enter");
  await until("every name", async () => ((await links.count()) === TABS.length ? true : undefined));
  assert.deepEqual(await links.allTextContents(), TABS.map(shortOf));
  assert.equal(plain(await all.innerText()), say("line.fewHolders"));
  // The keyboard goes on from the first name that came.
  assert.equal(await links.nth(6).evaluate((link) => link === document.activeElement), true);
}

/** Why the open application has no room, over its message box, or in the sidebar beside `other`. */
async function roomSaid(page: Page, say: Say, other: string, name: string) {
  const language = name.startsWith("ar") ? "ar" : "en";
  const why = noRoom(language, say, TABS.length);
  await shown(notice(page).getByText(why));
  assert.equal(await lineOf(page).getByText(why).count(), 0);
  await namesHolders(language, say, notice(page));
  const start = notice(page).getByRole("button", { name: say("line.start") });
  assert.equal(await start.isDisabled(), true);
  await attachmentShot(page, join(shots, `room-${name}.png`));
  const open = shownId(page);
  await openFrom(page, say, other);
  await shown(lineOf(page).getByText(why));
  await namesHolders(language, say, lineOf(page));
  await attachmentShot(page, join(shots, `room-other-${name}.png`));
  await openFrom(page, say, open);
}

for (const [language, appearance] of looks)
  void test(
    `in ${language}, the line says what makes room once as many pages wait as the memory allows, and goes on once one is done with`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const waits = {
        calls: [...firstTurnCalls(OTHER_FORM).slice(0, 2), handoff("login_required", "Sign in.")],
      };
      // One of them works again in its own tab.
      const again = { calls: [], waits: true };
      const turns = [...TABS.map(() => waits), again, LAST_TURN];
      const userData = freshFolder(`line-room-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const cues = { APPLYCALM_MEMORY: String(MEMORY) };
      const app = { ...(await startApp(userData, { language, appearance }, cues)), userData };
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, linkOf("alder"));
        await untilAt(app, 1);
        const first = shownId(page);
        for (const [at, tab] of TABS.entries()) {
          if (at === 0) continue;
          await sendNew(page, say, linkOf(tab));
          await untilAt(app, at + 1);
        }
        await sendNew(page, say, linkOf("gorse"));
        await untilLine(page, [shortOf("gorse")]);
        assert.deepEqual(await reasons(page), [say("line.waitsForRoom")]);
        await roomSaid(page, say, first, name);
        assert.equal(toldTasks(app.userData).length, TABS.length);
        await page.evaluate((id) => window.applycalm.handBack(id), first);
        await untilAt(app, TABS.length + 1, first);
        // The pages beside the one at work leave room, so it waits only for that one's website.
        const site = say("line.waitsForSite", { name: shortOf("alder") });
        await until("the reason", async () =>
          (await reasons(page)).join() === site ? true : undefined,
        );
        assert.equal(await page.locator("[data-part=room-holders]").count(), 0);
        await emptyPane(page, say);
        await attachmentShot(page, join(shots, `room-beside-${name}.png`));
        // A deleted one's page is emptied before the next takes its tab.
        await page.evaluate(
          async ({ application, deletes }) => {
            if (deletes) await window.applycalm.deleteApplication(application);
            else await window.applycalm.moveApplication({ application, status: "applied" });
          },
          { application: first, deletes: language === "ar" },
        );
        await siteCard(page, say, OTHER_FORM);
        assert.ok(tabPage(app, linkOf("gorse")));
        assert.equal(await lineOf(page).count(), 0);
        assert.equal(toldTasks(app.userData).length, TABS.length + 2);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
