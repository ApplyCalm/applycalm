// An agent outside ApplyCalm connects with the text Settings gives and suggests jobs, in the real
// app (ARCHITECTURE §3.7). The agent is scripted. Pictures in dist/e2e/outside-agents.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { outsideAgent, refusalOf, standingOf } from "../outside-agent.ts";
import {
  assertNoErrorsLogged,
  freshFolder,
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { cardOf, closeForms, on, press } from "./approval-steps.ts";
import { runsShown } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { told, untilTold } from "./notice-steps.ts";
import { until } from "./until.ts";
import {
  BOTH,
  brokeOnPurpose,
  button,
  choice,
  connected,
  dismissError,
  goTo,
  LOOKS,
  NARROW,
  shotsOf,
} from "./outside-steps.ts";

const neverInFront = watchFront();
after(closeForms);

// Made-up data only (AGENTS.md, rule 8).
const JOBS = {
  en: {
    first: { company: "Harbor Grid", role: "Product Designer" },
    second: { company: "Tern Instruments", role: "Interface Designer" },
    third: { company: "Cedar Loom", role: "Visual Designer" },
  },
  ar: {
    first: { company: "شبكة الميناء", role: "مصممة منتجات" },
    second: { company: "أجهزة الخرشنة", role: "مصممة واجهات" },
    third: { company: "نول الأرز", role: "مصممة بصرية" },
  },
} as const;
const LINK = "https://harbor-grid.example/jobs/7";
const DRAFT = "https://jobs.example.com/half-written";

/** A call that goes on while the test looks elsewhere, whose end names no other failure's place. */
function under<T>(call: Promise<T>): Promise<T> {
  void Promise.allSettled([call]);
  return call;
}

/** The row of the sidebar that leads to the card. */
const row = (page: Page) => page.locator("[data-part=outside-job]");
const feedOf = (page: Page) => page.locator("[data-part=feed]");

const nameOf = (say: Say, { company, role }: { readonly company: string; readonly role: string }) =>
  say("feed.lookedName", { role: `\u2068${role}\u2069`, company: `\u2068${company}\u2069` });

/** In a small window the button of the hidden sidebar says that a job waits, and leads to it. */
async function marksButton(page: Page, say: Say, role: string) {
  await setPageSize(page, NARROW);
  const marked = button(page, say("outsideJob.showSidebar"));
  await shown(marked);
  await shown(page.locator("[data-part=sidebar-waits]"));
  await marked.click();
  await shown(page.locator("[data-overlay]").getByText(role, { exact: true }));
  await page.keyboard.press("Escape");
  await shown(page.locator("[data-overlay]"), { state: "detached" });
}

/** Finds the first application by its words in the sidebar, where the job that waits stays in sight. */
async function searchKeepsRow(page: Page, role: string, shot: (name: string) => Promise<void>) {
  const box = page.locator("[data-part=sidebar]").getByRole("searchbox");
  await box.fill("zz");
  await shown(row(page).getByText(role, { exact: true }));
  await shot("search");
  await box.fill("");
}

/** On the page with the card, the row says so and the button of the hidden sidebar marks nothing. */
async function standsByCard(page: Page, say: Say) {
  await shown(row(page).locator('a[aria-current="page"]'));
  await setPageSize(page, NARROW);
  await shown(button(page, say("frame.showSidebar")));
  assert.equal(await page.locator("[data-part=sidebar-waits]").count(), 0);
  assert.equal(await page.getByText(say("start.next")).count(), 0, "the card has the page's room");
}

/** Says yes to the first job and opens it, where nothing has started. */
async function addsIt({ page }: RunningApp, say: Say, name: string) {
  await press(cardOf(page), say("approval.addApplication"));
  await shown(page.getByText(say("outsideJob.added"), { exact: true }));
  await shown(row(page), { state: "detached" });
  await shown(page.locator("[data-part=sidebar-waits]"), { state: "detached" });
  await page.getByRole("status").getByRole("link", { name, exact: true }).click();
  await shown(feedOf(page).getByText(say("feed.suggestedOutside"), { exact: true }));
  await shown(page.getByText(say("run.ended.notStarted"), { exact: true }));
  assert.deepEqual(await runsShown(page), []);
}

for (const look of LOOKS)
  void test(
    `in ${look.language} and ${look.appearance}, an agent outside the app suggests a job, and only the person's yes adds it`,
    LIMIT,
    async () => {
      const { first, second } = JOBS[look.language];
      const userData = freshFolder(`outside-${look.language}-${look.appearance}`);
      const app = await startApp(userData, look);
      const { page } = app;
      const say = messagesOf(look.language);
      const shot = shotsOf(page, look);
      try {
        await openSettings(page, "outside");
        await shown(choice(page, say, "off"));
        assert.equal(await choice(page, say, "off").isChecked(), true, "it is off by default");
        assert.equal(existsSync(join(userData, "outside-agents.json")), false);
        await shot("settings-off");
        await choice(page, say, "on").click();
        const agent = await outsideAgent(await connected(page, say, userData));
        await shot("settings");

        await goTo(page, "#applications");
        const came = under(agent.propose({ ...first, link: LINK }));
        await shown(row(page).getByText(first.role, { exact: true }));
        await untilTold(userData, 1);
        const body = say("notice.about", first);
        assert.deepEqual(told(userData), [{ title: say("notice.outsideJob"), body, sound: false }]);
        await marksButton(page, say, first.role);
        await shot("sidebar");
        await searchKeepsRow(page, first.role, shot);
        writeFileSync(join(userData, "notice-press"), "several");
        await shownWhen(page, () => location.hash === "#workspace/new", {});
        const card = cardOf(page);
        await shown(card.getByRole("heading", { name: say("outsideJob.asks") }));
        for (const text of [first.role, first.company, LINK])
          await shown(card.getByText(text, { exact: true }).first());
        await standsByCard(page, say);
        await on(card, say("approval.addApplication"));
        await shot("card");
        await addsIt(app, say, nameOf(say, first));
        // On a slow computer the call can end before the yes. The number then leads to its state.
        const { proposal } = await standingOf(came);
        assert.deepEqual(await agent.stateOf(proposal), { proposal, state: "needs_you" });

        await goTo(page, "#workspace/new");
        const box = page.locator("#composer");
        await box.fill(DRAFT);
        const again = under(agent.propose(second));
        await shown(card.getByText(second.role, { exact: true }));
        assert.equal(await box.inputValue(), DRAFT);
        assert.equal(
          await page.evaluate(() => document.activeElement?.id),
          "composer",
          "a card that comes leaves the person's typing alone",
        );
        await on(card, say("approval.addNothing"));
        await press(card, say("approval.addNothing"));
        const refused = say("outsideJob.refused", { name: nameOf(say, second) });
        await shown(page.getByText(refused, { exact: true }));
        await again;
        assert.match(await refusalOf(agent.propose(second)), /said no to this job/);
        await shot("refused");
      } finally {
        await app.close();
      }
      assertNoErrorsLogged(userData);
    },
  );

/** Waits until the app has kept what it knows of `jobs` jobs. */
const kept = (userData: string, jobs: number) =>
  until("the suggestion is kept", () => {
    const file = join(userData, "outside-agents.json");
    const count = readFileSync(file, "utf8").split('"proposal":').length - 1;
    return (!existsSync(`${file}.next`) && count === jobs) || undefined;
  });

/** Says no while the file can't be written, which the line in the card's place tells. */
async function refusesUnsaved(page: Page, say: Say, inTheWay: string, name: string) {
  mkdirSync(inTheWay);
  await press(cardOf(page), say("approval.addNothing"));
  await shown(page.getByText(say("outsideJob.refusedNotSaved", { name }), { exact: true }));
  await dismissError(page, say);
  rmdirSync(inTheWay);
}

for (const look of BOTH)
  void test(
    `in ${look.language}, an answer that can't be kept, a suggestion that ended and an added job each say so`,
    LIMIT,
    async () => {
      const { first, second, third } = JOBS[look.language];
      const userData = freshFolder(`outside-lines-${look.language}`);
      const { page, close } = await startApp(userData, look);
      const say = messagesOf(look.language);
      const shot = shotsOf(page, look);
      const card = cardOf(page);
      try {
        await openSettings(page, "outside");
        await choice(page, say, "on").click();
        const { address, key } = await connected(page, say, userData);
        const agent = await outsideAgent({ address, key });
        await goTo(page, "#workspace/new");

        const failing = under(agent.propose({ ...first, link: LINK }));
        await on(card, say("approval.addApplication"));
        await kept(userData, 1);
        const inTheWay = join(userData, "outside-agents.json.next");
        mkdirSync(inTheWay);
        await press(card, say("approval.addApplication"));
        const failed = page.getByText(say("outsideJob.failed", { name: nameOf(say, first) }));
        await shown(failed);
        await failing;
        await dismissError(page, say);
        await shot("add-failed");
        rmdirSync(inTheWay);
        brokeOnPurpose(userData, /EISDIR|EPERM|EACCES/, key);

        const adding = under(agent.propose({ ...first, link: LINK }));
        await on(card, say("approval.addApplication"));
        assert.equal(await failed.count(), 0, "an old line leaves the page to the next card");
        await press(card, say("approval.addApplication"));
        const added = page.getByRole("status").getByRole("link", { name: nameOf(say, first) });
        await shown(added);
        await adding;
        await added.focus();
        await shot("added");

        const refusing = under(agent.propose(third));
        await on(card, say("approval.addNothing"));
        await kept(userData, 2);
        await refusesUnsaved(page, say, inTheWay, nameOf(say, third));
        assert.match(await refusalOf(refusing), /said no to this job/);
        await shot("refused-not-saved");
        brokeOnPurpose(userData, /EISDIR|EPERM|EACCES/, key);

        const ending = agent.propose(second).catch(() => "cut off");
        await on(card, say("approval.addApplication"));
        // The switch goes off in the moment before the press.
        await page.evaluate((name) => {
          void window.applycalm.turnOutsideAgents(false);
          const all = [...document.querySelectorAll("[data-part=approval] button")];
          const yes = all.find(({ textContent }) => textContent === name);
          if (yes instanceof HTMLElement) yes.click();
        }, say("approval.addApplication"));
        await shown(page.getByText(say("outsideJob.gone", { name: nameOf(say, second) })));
        assert.equal(await ending, "cut off");
        await shot("ended");
      } finally {
        await close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
