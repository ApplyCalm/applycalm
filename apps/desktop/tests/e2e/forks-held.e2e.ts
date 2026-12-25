// A form held for Send it while another application for the same job was sent, on the computer and
// from a phone: neither sends it before the person goes on past the notice. And a step on a copy
// that fails, or can't be taken now, which says so where the person pressed.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { choose, handoff, read, toFill, turnsIn, type } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import {
  confirmsItsSite,
  cvCard,
  FORK,
  forks,
  notice,
  opens,
  pictures,
  shots,
  untilFocused,
  WIDE,
} from "./fork-steps.ts";
import { JOB, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { handOn } from "./phone-hand.ts";
import { fillsFrom, withPhone } from "./phone-person.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
mkdirSync(shots, { recursive: true });
const shot = (name: string) => join(shots, name);

const POSTS = forms.pageUrl("choice-posts-here");
const FORM = forms.pageUrl("greenhouse");
const SITE = new URL(POSTS).host;
// Made-up data only (AGENTS.md, rule 8).
const CHOOSES = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", "Send it.")],
};
const FILLED = "I filled your name. Read the form.";
const FILLS = [read, type("First name *", "Rana"), handoff("ready_to_submit", FILLED)];
const OPENS_FORM = {
  name: "ac_browser_navigate",
  arguments: { target: { kind: "confirmed-form" } },
};
const sent = () => forms.requests.filter((request) => request.submit).length;

/** Runs `sql` on the workspace of the app on `userData`, as the app runs. */
function runSql(userData: string, sql: string): void {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE), { timeout: STEP_MS });
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

/** The person applied elsewhere with application `id`, and says so. */
const applied = (page: Page, id: string) =>
  page.evaluate(
    (application) => window.applycalm.moveApplication({ application, status: "applied" }),
    id,
  );

/** The number of the form that application `id` holds, once the page may send it. */
const heldForm = (page: Page, id: string) =>
  page.evaluate(async (application) => {
    const [form] = (await window.applycalm.getJob(application)).heldOpen;
    return form ?? "";
  }, id);

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a held form stays while another application for the job was sent, until the person goes on`,
    LIMIT,
    async () => {
      const app = await appWith(
        `forks-held-${language}`,
        language,
        turnsIn(language, POSTS, [CHOOSES]),
      );
      const { page, userData } = app;
      const say = messagesOf(language);
      const before = sent();
      try {
        await setPageSize(page, WIDE);
        await toFill(page, say, POSTS, "handoff");
        const origin = shownId(page);
        const card = page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        const sendIt = card.getByRole("button", { name: say("feed.sendIt") });
        await shown(sendIt, { timeout: STEP_MS });
        await applied(page, await forks(page, say, JOB.role));
        await opens(page, origin);
        await shown(card.getByText(say("fork.heldSent")), { timeout: STEP_MS });
        assert.equal(await sendIt.isDisabled(), true);
        // A press that reached the app all the same sends nothing.
        const form = await heldForm(page, origin);
        assert.notEqual(form, "");
        await page.evaluate((send) => window.applycalm.sendHeldForm(send), {
          application: origin,
          form,
        });
        assert.deepEqual([sent(), await heldForm(page, origin)], [before, form]);
        const strip = notice(page);
        await shown(strip.getByText(say("fork.sent", { name: FORK })));
        await shown(strip.getByRole("link", { name: FORK, exact: true }));
        await pictures(page, shot(`${language}-held`));
        await failsOnce(page, say, userData, language);
        await strip.getByRole("button", { name: say("fork.goOn") }).click();
        await shown(strip, { state: "detached" });
        await untilFocused(page, "[data-draft] textarea");
        await sendIt.click({ timeout: STEP_MS });
        await shown(page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );

/** The yes that could not be saved leaves the strip, which says so, and keeps the focus. */
async function failsOnce(page: Page, say: Say, userData: string, language: string) {
  runSql(
    userData,
    `CREATE TRIGGER refuse_yes BEFORE UPDATE OF known_sent_json ON forks
      BEGIN SELECT RAISE(ABORT, 'made-up refusal'); END`,
  );
  const strip = notice(page);
  await strip.getByRole("button", { name: say("fork.goOn") }).click();
  await shown(strip.getByText(say("fork.failed")), { timeout: STEP_MS });
  await untilFocused(page, "[data-part=fork-notice] button");
  await pictures(page, shot(`${language}-failed`));
  runSql(userData, "DROP TRIGGER refuse_yes");
}

void test(
  "a phone sends no held form while another application for the job was sent, until the person goes on",
  LIMIT,
  async () => {
    const { app, say, phone } = await withPhone(
      "forks-phone",
      "en",
      turnsIn("en", POSTS, [CHOOSES]),
    );
    const { page } = app;
    try {
      const hand = handOn(phone);
      const before = sent();
      const application = await fillsFrom(hand, page, say, POSTS);
      await hand.waitsFor("form");
      const card = page.getByRole("article").filter({ hasText: say("feed.held", { site: SITE }) });
      await shown(card, { timeout: STEP_MS });
      const [held] = (await hand.job(application)).forms ?? [];
      const send = { application, form: held?.form ?? "" };
      await hand.takes(await hand.watches(application));
      await applied(
        page,
        await page.evaluate((id) => window.applycalm.forkApplication(id), application),
      );
      assert.equal((await hand.call("sendHeldForm", send)).done, false);
      assert.equal(sent(), before);
      await notice(page)
        .getByRole("button", { name: say("fork.goOn") })
        .click({ timeout: STEP_MS });
      await shown(notice(page), { state: "detached" });
      assert.equal((await hand.call("sendHeldForm", send)).done, true);
      await shown(page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
      assert.equal(sent(), before + 1);
    } finally {
      await app.close();
    }
  },
);

/** Puts the focus on `button` as the Tab key would, so it shows its ring. */
async function tabsTo(page: Page, part: string) {
  await page.keyboard.press("Tab");
  await page.locator(`${part} button`).last().focus();
  await untilFocused(page, `${part} button`);
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a copy says why its CV can't go back to an open form, and waits to be asked for its own`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [{ calls: FILLS }, { calls: [OPENS_FORM, ...FILLS] }]);
      const app = await appWith(`forks-waits-${language}`, language, turns);
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, WIDE);
        await toFill(page, say, FORM);
        await shown(page.getByText(FILLED), { timeout: STEP_MS });
        await forks(page, say, JOB.role);
        const card = cvCard(page, say);
        const reason = say("fork.refusedForm", { name: isolated(JOB.role) });
        await shown(card.getByText(reason));
        const back = card.getByRole("button", { name: say("fork.bringBack") });
        assert.equal(await back.getAttribute("aria-disabled"), "true");
        await tabsTo(page, "[data-part=fork-cv]");
        await page.keyboard.press("Enter");
        assert.equal(await page.getByRole("alertdialog").count(), 0);
        await pictures(page, shot(`${language}-refused`), "[data-part=fork-cv]");
        await confirmsItsSite(page, say);
        await card.getByRole("button", { name: say("workspace.approveCv") }).click();
        const strip = notice(page);
        await shown(strip.getByText(say("fork.asksForm")), { timeout: STEP_MS });
        await tabsTo(page, "[data-part=fork-notice]");
        await pictures(page, shot(`${language}-waits`));
        await page.keyboard.press("Enter");
        await shown(strip, { state: "detached" });
        await untilFocused(page, "[data-draft] textarea");
        await shown(page.getByText(FILLED), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
