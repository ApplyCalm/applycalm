// A second application for the same job (docs/T3_FEATURES.md §2, "Fork"): it starts with the CV of
// the first and no turn, tries another CV, and takes it back. Neither of the two goes on past its
// CV before the person knows that the other was sent.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { appearIn } from "./appear.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { choose, handoff, read, toCv, turnsIn, toFill, type, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import {
  confirmsBringBack,
  cvCard,
  FORK,
  forks,
  notice,
  opens,
  OTHER_SUMMARY,
  sidebarRow,
  SUMMARY,
  turnsWith,
} from "./fork-steps.ts";
import { JOB, runsShown, shownId, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { opens as opensPage } from "./profile-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
// Pictures of each step, kept in apps/desktop/dist/e2e/forks for the owner.
const shots = join(import.meta.dirname, "../../dist/e2e/forks");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const POSTS = forms.pageUrl("choice-posts-here");
// Made-up data only (AGENTS.md, rule 8).
const FILLED = "I filled your name. Read the form.";
const READY_TURN = {
  calls: [read, type("First name *", "Rana"), handoff("ready_to_submit", FILLED)],
};
// A fork has a tab of its own, which shows no page before its agent opens the form.
const FORM_TURN = {
  calls: [
    { name: "ac_browser_navigate", arguments: { target: { kind: "confirmed-form" } } },
    ...READY_TURN.calls,
  ],
};
// The window's own size, as a picture beside a page the tab shows is cut to the window.
const WIDE = { width: 1280, height: 768 };
const SMALL = { width: 960, height: 640 };

/** Takes the page as it stands in both looks, and in the smallest window. */
async function pictures(page: Page, name: string): Promise<void> {
  for (const appearance of ["dark", "light"] as const) {
    await appearIn(page, appearance);
    await shown(page.locator("[data-screen]"));
    await attachmentShot(page, join(shots, `${name}-${appearance}.png`));
    await setPageSize(page, SMALL);
    await shown(page.locator("[data-screen]"));
    await attachmentShot(page, join(shots, `${name}-${appearance}-960.png`));
    await setPageSize(page, WIDE);
  }
}

interface Journey {
  readonly page: Page;
  readonly say: Say;
  readonly userData: string;
  readonly language: string;
}

const kinds = async (page: Page) =>
  (await runsShown(page)).flatMap((run) => run.events.map(({ kind }) => kind));

/** The fork starts with the first application's CV and says so, and its agent was told nothing. */
async function startsWhole(page: Page, say: Say, userData: string, origin: string) {
  const told = toldTasks(userData).length;
  const fork = await forks(page, say, JOB.role);
  assert.notEqual(fork, origin);
  const from = page.locator("[data-part=forked]").getByRole("link", { name: JOB.role });
  assert.equal(await from.getAttribute("href"), `#workspace/${origin}`);
  await shown(page.locator("[data-part=fork-crumb]").getByRole("link", { name: JOB.role }));
  await shown(cvCard(page, say).getByText(SUMMARY));
  // A yes to a site counts for one application, so the fork asks about its own.
  const site = page.locator("article").filter({ hasText: say("site.question") });
  await shown(site);
  assert.deepEqual(await kinds(page), ["forked", "site", "fit", "cvChoice", "tailor"]);
  await shown(sidebarRow(page, FORK).locator("[data-fork]"));
  assert.equal(await sidebarRow(page, JOB.role).locator("[data-fork]").count(), 0);
  assert.equal(toldTasks(userData).length, told);
  await site.getByRole("button", { name: say("site.confirm") }).click();
  await shown(site.getByRole("button", { name: say("site.confirm") }), { state: "detached" });
  assert.equal(
    toldTasks(userData).length,
    told,
    "a yes to the site starts nothing while a CV waits",
  );
  return fork;
}

/** The person starts the fork from Maps, the other CV, and its own changes come. */
async function triesAnother(page: Page, say: Say) {
  await cvCard(page, say)
    .getByRole("button", { name: say("fork.chooseAnother") })
    .click();
  const fit = page
    .locator("article")
    .filter({ hasText: say("fit.title") })
    .last();
  await fit.getByRole("radio", { name: /Maps/ }).click({ timeout: STEP_MS });
  await fit.getByRole("button", { name: say("fit.tailor") }).click();
  await shown(cvCard(page, say).getByText(OTHER_SUMMARY), { timeout: STEP_MS });
}

/** The fork's CV goes back to the first application, whose own waits there until it is approved. */
async function bringsBack(page: Page, say: Say, origin: string, name: string) {
  const ask = cvCard(page, say).getByRole("button", { name: say("fork.bringBack") });
  await ask.click();
  const dialog = page.getByRole("alertdialog");
  await shown(dialog.getByText(say("fork.bringStays")));
  await pictures(page, `${name}-bring-back`);
  await confirmsBringBack(page, say);
  assert.equal(shownId(page), origin);
  await shown(cvCard(page, say).getByText(OTHER_SUMMARY));
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a fork tries another CV, brings it back, and stands beside the one that was sent`,
    LIMIT,
    async () => {
      const turns = turnsWith(language, FORM, [READY_TURN, FORM_TURN]);
      const app = await appWith(`forks-${language}`, language, turns);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, WIDE);
        await toCv(page, say, FORM);
        const origin = shownId(page);
        const fork = await startsWhole(page, say, userData, origin);
        await pictures(page, `${language}-fork`);
        await triesAnother(page, say);
        await bringsBack(page, say, origin, language);
        await pictures(page, `${language}-brought`);
        await keepsThenBringsAgain(page, say, origin, fork);
        await sendsFirst(page, say);
        await toldBeforeForm({ page, say, userData, language }, fork);
        await listedTogether(page, say, fork, language);
        await outlivesFirst(page, say, origin, fork);
      } finally {
        await app.close();
      }
    },
  );

/** Keep the CV I had gives the first application its own changes back, and the CV can come again. */
async function keepsThenBringsAgain(page: Page, say: Say, origin: string, fork: string) {
  const card = cvCard(page, say);
  await card.getByRole("button", { name: say("fork.keepOwn") }).click();
  await shown(card.getByText(SUMMARY), { timeout: STEP_MS });
  await shown(page.locator("[data-part=fork-cv]"), { state: "detached" });
  await opens(page, fork);
  await cvCard(page, say)
    .getByRole("button", { name: say("fork.bringBack") })
    .click();
  await confirmsBringBack(page, say);
  assert.equal(shownId(page), origin);
  await shown(card.getByText(OTHER_SUMMARY));
}

/** The first application goes out with the fork's CV. */
async function sendsFirst(page: Page, say: Say) {
  await cvCard(page, say)
    .getByRole("button", { name: say("workspace.approveCv") })
    .click();
  await shown(page.getByText(FILLED), { timeout: STEP_MS });
  await untilEnded(page, "ended");
  await page
    .locator("header")
    .getByRole("button", { name: say("workspace.markApplied") })
    .click();
  await shown(page.locator("[data-part=record]"), { timeout: STEP_MS });
}

/** The fork says the other was sent, and its agent opens the form once the person asks. */
async function toldBeforeForm({ page, say, userData, language }: Journey, fork: string) {
  await opens(page, fork);
  const told = toldTasks(userData).length;
  await shown(cvCard(page, say).getByText(say("fork.refusedSent", { name: isolated(JOB.role) })));
  await cvCard(page, say)
    .getByRole("button", { name: say("workspace.approveCv") })
    .click();
  const strip = notice(page);
  await shown(strip.getByText(say("fork.sent", { name: isolated(JOB.role) })), {
    timeout: STEP_MS,
  });
  await shown(strip.getByText(say("fork.twice")));
  await pictures(page, `${language}-notice`);
  assert.equal(toldTasks(userData).length, told, "the agent waits for the person");
  await strip.getByRole("button", { name: say("fork.fillAnyway") }).click();
  await shown(strip, { state: "detached" });
  await shown(page.getByText(FILLED), { timeout: STEP_MS });
  assert.equal(toldTasks(userData).length, told + 1);
}

/** The record of the fork lists both, each with its CV. */
async function listedTogether(page: Page, say: Say, fork: string, language: string) {
  await page.evaluate((id) => {
    location.hash = `#applications/${id}`;
  }, fork);
  const family = page.locator("[data-part=record] [data-part=family]");
  await shown(family, { timeout: STEP_MS });
  assert.deepEqual(await family.locator("bdi").allInnerTexts(), [JOB.role, "Maps", FORK, "Maps"]);
  await shown(family.getByRole("link", { name: JOB.role }));
  // Its row in the list is told from the one of the same job.
  assert.equal(await page.locator("main li [data-fork]").count(), 1);
  // The first one left the sidebar as it was sent, and the fork keeps its mark there.
  assert.equal(await sidebarRow(page, FORK).locator("[data-fork]").innerText(), say("fork.mark"));
  await family.scrollIntoViewIfNeeded();
  await pictures(page, `${language}-record`);
  assert.equal(await family.getByText(say("fork.noCv")).count(), 0);
}

/** The first application is deleted, and the fork is whole. */
async function outlivesFirst(page: Page, say: Say, origin: string, fork: string) {
  await page.evaluate((id) => {
    location.hash = `#applications/${id}`;
  }, origin);
  const record = page.locator("[data-part=record]");
  await record.getByRole("button", { name: say("commands.delete"), exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: say("commands.delete"), exact: true })
    .click();
  await shown(page.getByRole("alertdialog"), { state: "detached" });
  await opens(page, fork);
  await shown(page.getByText(say("fork.fromDeleted"), { exact: true }), { timeout: STEP_MS });
  await shown(page.locator("[data-part=fork-crumb]"), { state: "detached" });
  await shown(page.getByText(OTHER_SUMMARY));
}

void test(
  "the question about the CV hides the page in the tab, which would draw over it",
  LIMIT,
  async () => {
    const app = await appWith("forks-over-page", "en", turnsWith("en", FORM, []));
    const { page } = app;
    const say = messagesOf("en");
    try {
      await setPageSize(page, WIDE);
      await toCv(page, say, FORM);
      await forks(page, say, JOB.role);
      await opensPage(page, say, FORM);
      const tab = page.locator("[data-part=browser] [data-part=page]");
      await shown(tab, { timeout: STEP_MS });
      const ask = cvCard(page, say).getByRole("button", { name: say("fork.bringBack") });
      for (const leave of [say("commands.cancel"), "Escape"]) {
        await ask.click();
        const dialog = page.getByRole("alertdialog");
        await shown(dialog);
        await shown(tab, { state: "detached" });
        if (leave === "Escape") await page.keyboard.press("Escape");
        else await dialog.getByRole("button", { name: leave }).click();
        await shown(dialog, { state: "detached" });
        await shown(tab);
      }
    } finally {
      await app.close();
    }
  },
);

const sent = () => forms.requests.filter((request) => request.submit).length;

void test(
  "in en, a form held for Send it stays while another application for the job was sent, until the person goes on",
  LIMIT,
  async () => {
    const chooses = {
      calls: [read, choose("Start date", "March"), handoff("button_needs_human", "Send it.")],
    };
    const app = await appWith("forks-held", "en", turnsIn("en", POSTS, [chooses]));
    const { page } = app;
    const say = messagesOf("en");
    const before = sent();
    try {
      await setPageSize(page, WIDE);
      await toFill(page, say, POSTS, "handoff");
      const origin = shownId(page);
      const card = page
        .getByRole("article")
        .filter({ hasText: say("feed.held", { site: new URL(POSTS).host }) });
      const sendIt = card.getByRole("button", { name: say("feed.sendIt") });
      await shown(sendIt, { timeout: STEP_MS });
      const fork = await forks(page, say, JOB.role);
      // The person applied elsewhere with the fork, and says so.
      await page.evaluate(
        (application) => window.applycalm.moveApplication({ application, status: "applied" }),
        fork,
      );
      await opens(page, origin);
      await shown(card.getByText(say("fork.heldSent")), { timeout: STEP_MS });
      assert.equal(await sendIt.isDisabled(), true);
      const strip = notice(page);
      await shown(strip.getByText(say("fork.sent", { name: isolated(FORK) })));
      await attachmentShot(page, join(shots, "en-held.png"));
      assert.equal(sent(), before);
      await strip.getByRole("button", { name: say("fork.goOn") }).click();
      await shown(strip, { state: "detached" });
      await sendIt.click({ timeout: STEP_MS });
      await shown(page.getByText(say("feed.heldSent", { site: new URL(POSTS).host })), {
        timeout: STEP_MS,
      });
      assert.equal(sent(), before + 1);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
