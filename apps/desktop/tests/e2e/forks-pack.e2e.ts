// Two applications for a job that only a job board lists. The CV of the copy goes to the first one
// and is given up there, and neither the pack that was due nor one made before is lost by it.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { isolated } from "../../src/renderer/format.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { SUMMARY, TAILOR_TURN, untilEnded } from "./fill-steps.ts";
import { appWith, FIT_TURN, importCvs, importTurn } from "./fit-steps.ts";
import { cvCard, FORK, forks, notice, opens, pictures, shots, WIDE } from "./fork-steps.ts";
import {
  approvalOf,
  JOB,
  kindsShown,
  runsShown,
  shownId,
  toldTasks,
  untilKind,
} from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const REVISED = "Map engineer who names the maps gardeners read.";
const QUESTION = "Why Orchard Lane?";
const turnsIn = (language: "en" | "ar") => [
  importTurn(language),
  {
    calls: [
      { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
      { name: "ac_browser_snapshot", arguments: {} },
      { name: "ac_job_record", arguments: JOB },
      {
        name: "ac_route_propose",
        arguments: { kind: "board_only", evidence: "Shown on the posting." },
      },
    ],
  },
  FIT_TURN,
  TAILOR_TURN,
  {
    calls: [
      {
        name: "ac_resume_propose_diff",
        arguments: { patches: [{ kind: "replace_summary", text: REVISED, cites: [1] }] },
      },
    ],
  },
  {
    calls: [
      {
        name: "ac_pack_prepare",
        arguments: {
          answers: [{ question: QUESTION, answer: "I plan gardens with neighbours." }],
          note: "Paste the answer on the board.",
        },
      },
    ],
  },
];

/** The first application waits with its CV approved, as its copy is marked as sent. */
async function heldByCopy(page: Page, say: Say) {
  await importCvs(page);
  await page.getByLabel(say("composer.label")).fill(forms.pageUrl("employer"));
  await page.getByRole("button", { name: say("composer.send") }).click();
  await untilKind(page, "fit");
  // A job board needs no site, so none is asked about.
  assert.equal((await kindsShown(page)).includes("site"), false);
  await page
    .getByRole("button", { name: say("fit.tailor") })
    .first()
    .click();
  await shown(cvCard(page, say).getByText(SUMMARY), { timeout: STEP_MS });
  await untilEnded(page, "ended");
  const first = shownId(page);
  const copy = await forks(page, say, JOB.role);
  await page.evaluate(
    (application) => window.applycalm.moveApplication({ application, status: "applied" }),
    copy,
  );
  await opens(page, first);
  const approve = cvCard(page, say).getByRole("button", { name: say("workspace.approveCv") });
  await approve.click();
  await shown(approve, { state: "detached", timeout: STEP_MS });
  await shown(notice(page).getByText(say("fork.sent", { name: FORK })), { timeout: STEP_MS });
  return { first, copy };
}

const brought = (page: Page) => page.locator("[data-part=cv-brought]");

/** The copy's CV comes to the application on show, once that one is done with its last step. */
async function brings(page: Page, say: Say, copy: string) {
  const until = Date.now() + STEP_MS;
  const asks = () => page.evaluate((id) => window.applycalm.bringCvBack(id), copy);
  while ((await asks()) === null) {
    if (Date.now() > until) assert.fail("the application never took the CV");
    await setImmediate();
  }
  await shown(brought(page).getByText(say("fork.brought", { name: isolated(FORK) })), {
    timeout: STEP_MS,
  });
}

/** The person comments on the CV brought, and a turn of the agent answers. */
async function comments(page: Page, application: string) {
  const { revision } = await approvalOf(page, []);
  const comment = { index: 0, text: "Name the maps." };
  await page.evaluate((ask) => window.applycalm.askCvChanges(ask), {
    application,
    revision,
    comments: [comment],
    dropped: [],
  });
  await shown(page.getByText(REVISED), { timeout: STEP_MS });
  await untilEnded(page, "ended");
}

/** The person keeps the CV that was there, and the one brought goes. */
async function keepsOwn(page: Page, say: Say) {
  await brought(page)
    .getByRole("button", { name: say("fork.keepOwn") })
    .click();
  await shown(brought(page), { state: "detached" });
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a CV given up holds back no pack, and a pack for another CV can't be used`,
    LIMIT,
    async () => {
      const app = await appWith(`forks-pack-${language}`, language, turnsIn(language));
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, WIDE);
        const { first, copy } = await heldByCopy(page, say);
        await brings(page, say, copy);
        await comments(page, first);
        await keepsOwn(page, say);
        const told = toldTasks(userData).length;
        // The turn that answered the comments is no reason for the pack to wait for ever.
        await notice(page)
          .getByRole("button", { name: say("fork.goOn") })
          .click();
        const pack = page.locator("[data-part=pack-card]");
        await shown(pack.getByText(QUESTION), { timeout: STEP_MS });
        await untilEnded(page, "ended");
        assert.equal(await pack.getByRole("button").count(), 2);
        assert.equal(toldTasks(userData).length, told + 1);

        await brings(page, say, copy);
        await shown(pack.getByText(say("pack.earlier")));
        assert.equal(await pack.getByRole("button").count(), 0);
        await pictures(page, join(shots, `${language}-earlier-pack`), "[data-part=pack-card]");
        await keepsOwn(page, say);
        await shown(pack.getByRole("button", { name: say("pack.copy"), exact: true }));
        assert.equal(await pack.getByText(say("pack.earlier")).count(), 0);
        assert.equal((await runsShown(page)).length, 5);
        assert.equal(toldTasks(userData).length, told + 1, "a pack that stands is made once");
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
