// A second application for the same job (docs/T3_FEATURES.md §2, "Fork"): it starts with the CV of
// the first and no turn, tries another CV, and takes it back. Neither of the two goes on past its
// CV before the person knows that the other was sent.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, toCv, type, untilEnded } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import {
  confirmsBringBack,
  confirmsItsSite,
  cvCard,
  FORK,
  forks,
  notice,
  opens,
  OTHER_SUMMARY,
  pictures,
  shots,
  sidebarRow,
  SUMMARY,
  turnsWith,
  untilFocused,
  WIDE,
} from "./fork-steps.ts";
import { JOB, runsShown, shownId, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { opens as opensPage } from "./profile-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
mkdirSync(shots, { recursive: true });
const shot = (name: string) => join(shots, name);

const FORM = forms.pageUrl("greenhouse");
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
interface Journey {
  readonly page: Page;
  readonly say: Say;
  readonly userData: string;
  readonly language: string;
}

const kinds = async (page: Page) =>
  (await runsShown(page)).flatMap((run) => run.events.map(({ kind }) => kind));

/** The fork starts with the first application's CV and says so, and its agent was told nothing. */
async function startsWhole({ page, say, userData, language }: Journey, origin: string) {
  const told = toldTasks(userData).length;
  const fork = await forks(page, say, JOB.role);
  assert.notEqual(fork, origin);
  const from = page.locator("[data-part=forked]").getByRole("link", { name: JOB.role });
  assert.equal(await from.getAttribute("href"), `#workspace/${origin}`);
  await shown(page.locator("[data-part=fork-crumb]").getByRole("link", { name: JOB.role }));
  // Its own name stands in the header, so nobody takes it for the first one.
  await shown(page.getByRole("heading", { level: 1, name: FORK, exact: true }));
  await shown(cvCard(page, say).getByText(SUMMARY));
  await shown(page.locator("[data-part=forked]").getByText(say("fork.ownYes")));
  // A yes to a site counts for one application, so the fork asks about its own.
  const site = page.locator("article").filter({ hasText: say("site.question") });
  await shown(site);
  assert.deepEqual(await kinds(page), ["forked", "site", "fit", "cvChoice", "tailor"]);
  await shown(sidebarRow(page, FORK).locator("[data-fork]"));
  assert.equal(await sidebarRow(page, JOB.role).locator("[data-fork]").count(), 0);
  const search = page.locator("[data-part=sidebar]").getByRole("searchbox");
  await search.fill(JOB.role);
  await shown(page.getByRole("navigation", { name: say("frame.searchResults") }));
  await shown(sidebarRow(page, FORK).locator("[data-fork]"));
  assert.equal(await sidebarRow(page, JOB.role).locator("[data-fork]").count(), 0);
  await search.press("Escape");
  assert.equal(toldTasks(userData).length, told);
  await pictures(page, shot(`${language}-opens`), "[data-part=forked]");
  await confirmsItsSite(page, say);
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
  await untilFocused(page, "[data-card=fit]");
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
  await shown(dialog.getByText(say("fork.bringWhere", { name: isolated(JOB.role) })));
  // No change is off, so nothing is said of one.
  assert.equal(await dialog.getByText(say("fork.bringAll")).count(), 0);
  await pictures(page, shot(`${name}-bring-back`));
  await confirmsBringBack(page, say);
  assert.equal(shownId(page), origin);
  await shown(cvCard(page, say).getByText(OTHER_SUMMARY));
}

/** The feed of the first application says that a copy was made, and opens it. */
async function toldOfCopy(page: Page, say: Say, fork: string) {
  const line = page.locator("[data-part=copy-made]");
  await shown(line.getByText(say("fork.made")));
  const link = line.getByRole("link", { name: FORK, exact: true });
  assert.equal(await link.getAttribute("href"), `#workspace/${fork}`);
}

void test(
  "in ar, a fork tries another CV, brings it back, and stands beside the one that was sent",
  LIMIT,
  async () => {
    const turns = turnsWith("ar", FORM, [READY_TURN, FORM_TURN]);
    const app = await appWith("forks-ar", "ar", turns);
    const { page, userData } = app;
    const say = messagesOf("ar");
    try {
      await setPageSize(page, WIDE);
      await toCv(page, say, FORM);
      const origin = shownId(page);
      const fork = await startsWhole({ page, say, userData, language: "ar" }, origin);
      await pictures(page, shot("ar-fork"), "[data-card=cv]");
      await triesAnother(page, say);
      await bringsBack(page, say, origin, "ar");
      await toldOfCopy(page, say, fork);
      await pictures(page, shot("ar-brought"), "[data-part=cv-brought]");
      await keepsThenBringsAgain(page, say, origin, fork);
      await sendsFirst(page, say);
      await toldBeforeForm({ page, say, userData, language: "ar" }, fork);
      await listedTogether(page, say, fork, "ar");
      await outlivesFirst({ page, say, userData, language: "ar" }, origin, fork);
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
  await shown(page.locator("[data-part=cv-brought]"), { state: "detached" });
  await untilFocused(page, "[data-card=cv]");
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
  // The strip says that the first one was sent, so the button alone is off, with its reason.
  const back = cvCard(page, say).getByRole("button", { name: say("fork.bringBack") });
  assert.equal(await back.getAttribute("aria-disabled"), "true");
  const refused = say("fork.refusedSent", { name: isolated(JOB.role) });
  assert.equal(await back.getAttribute("title"), refused);
  await cvCard(page, say)
    .getByRole("button", { name: say("workspace.approveCv") })
    .click();
  const strip = notice(page);
  await shown(strip.getByText(say("fork.sent", { name: JOB.role })), { timeout: STEP_MS });
  await shown(strip.getByRole("link", { name: JOB.role }));
  await shown(strip.getByText(say("fork.twice")));
  const fill = strip.getByRole("button", { name: say("fork.fillAnyway") });
  await shown(fill);
  await pictures(page, shot(`${language}-notice`));
  assert.equal(toldTasks(userData).length, told, "the agent waits for the person");
  await fill.click();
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
  assert.deepEqual(await family.locator("bdi").allInnerTexts(), [JOB.role, FORK]);
  assert.equal(await family.getByText(say("fork.cv", { name: isolated("Maps") })).count(), 2);
  assert.equal(await family.getByText(say("fork.mark"), { exact: true }).count(), 1);
  await shown(page.locator("[data-part=record]").getByRole("heading", { name: FORK, exact: true }));
  await shown(family.getByRole("link", { name: JOB.role }));
  // Its row in the list is told from the one of the same job.
  const row = page.locator("main li").filter({ has: page.locator("[data-fork]") });
  assert.equal(await row.count(), 1);
  assert.equal(await row.locator("[data-role]").textContent(), FORK);
  // The first one left the sidebar as it was sent, and the fork keeps its mark there.
  assert.equal(await sidebarRow(page, FORK).locator("[data-fork]").innerText(), say("fork.mark"));
  await family.scrollIntoViewIfNeeded();
  await pictures(page, shot(`${language}-record`));
  assert.equal(await family.getByText(say("fork.noCv")).count(), 0);
}

/** The first application is deleted, and the fork is whole. */
async function outlivesFirst({ page, say, language }: Journey, origin: string, fork: string) {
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
  const start = page.locator("[data-part=forked]");
  await shown(start.getByText(say("fork.fromDeleted")), { timeout: STEP_MS });
  await shown(page.locator("[data-part=fork-crumb]"), { state: "detached" });
  await shown(page.getByText(OTHER_SUMMARY));
  await shown(sidebarRow(page, FORK).locator("[data-fork]"));
  await pictures(page, shot(`${language}-deleted`), "[data-part=forked]");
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

void test("the app never came to the front while the tests ran", neverInFront);
