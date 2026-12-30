// The agent suggests a copy to try another CV, and in that copy its CV for the original, and the
// person says yes or no to each, in the real app (ARCHITECTURE §3.6). The agent is scripted. Pictures
// in dist/e2e/thread-copy.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { asking, closeForms, keptAnswers, type Look, on, press } from "./approval-steps.ts";
import { SUMMARY, TAILOR_TURN, toCv } from "./fill-steps.ts";
import { attachmentShot, FIT_TURN, importTurn } from "./fit-steps.ts";
import { confirmsItsSite, cvCard, notice } from "./fork-steps.ts";
import { hears, listen } from "./helper-steps.ts";
import { firstTurnCalls, heard, JOB, shownId, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});
const SHOTS = join(import.meta.dirname, "../../dist/e2e/thread-copy");
mkdirSync(SHOTS, { recursive: true });
const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 960, height: 640 };
const FORM = forms.pageUrl("greenhouse");

// Made-up data only (AGENTS.md, rule 8).
const JOBS = {
  en: { company: JOB.company, role: JOB.role },
  ar: { company: "درب البستان", role: "مهندسة خرائط" },
} as const;

const suggest = (action: "copy" | "use_in_original") => ({
  name: "ac_thread_copy",
  arguments: { action },
});

/** What the agent does in each of the two applications. */
const turnsIn = (language: Look["language"]) => [
  importTurn(language),
  {
    application: 1,
    calls: firstTurnCalls(FORM).map((call) =>
      call.name === "ac_job_record"
        ? { ...call, arguments: { ...JOB, ...JOBS[language], language } }
        : call,
    ),
  },
  { application: 1, ...FIT_TURN },
  { application: 1, ...TAILOR_TURN },
  { application: 1, calls: [suggest("use_in_original"), suggest("copy")] },
  { application: 2, calls: [suggest("use_in_original")] },
];

const feedOf = (page: Page) => page.locator("[data-part=feed]");

/** A picture at each size of the window. */
const shotsOf =
  (page: Page, { language, appearance }: Look) =>
  async (name: string) => {
    for (const [size, end] of [
      [NARROW, "-narrow"],
      [WIDE, ""],
    ] as const) {
      await setPageSize(page, size);
      await shownWhen(
        page,
        ({ width, height }) => innerWidth === width && innerHeight === height,
        size,
      );
      await attachmentShot(page, join(SHOTS, `${name}-${language}-${appearance}${end}.png`));
    }
  };

interface Journey {
  readonly page: Page;
  readonly say: Say;
  readonly userData: string;
  readonly shot: (name: string) => Promise<void>;
  /** The names of the application and of its copy, as the feed links to them. */
  readonly names: { readonly original: string; readonly copy: string };
}

/** The person says yes to the copy, which the feed then names, and its agent is told nothing. */
async function saysYesToCopy({ page, say, userData, shot, names }: Journey, original: string) {
  const card = await asking(page, say("approval.copy"));
  await shown(card.getByText(say("approval.copyDoes"), { exact: true }));
  await on(card, say("approval.makeCopy"));
  await hears(page, say("approval.copy"));
  await shot("copy-card");
  const told = toldTasks(userData).length;
  await press(card, say("approval.makeCopy"));

  const link = feedOf(page).getByRole("link", { name: names.copy, exact: true });
  await shown(link, { timeout: STEP_MS });
  await shown(feedOf(page).getByText(say("approval.copied"), { exact: true }));
  assert.deepEqual(await keptAnswers(page), ["allowed"]);
  assert.equal(await page.locator("[data-part=copy-made]").count(), 0, "one line says it");
  await link.evaluate((one) => one.scrollIntoView({ block: "center" }));
  await shot("copy-made");
  await link.click();
  await shown(page.locator("[data-part=forked]"), { timeout: STEP_MS });
  assert.notEqual(shownId(page), original);
  assert.equal(toldTasks(userData).length, told, "the copy started an agent by itself");
}

/** The person has the copy go on up to its form, whose agent suggests its CV for the original. */
async function goesOnInCopy({ page, say }: Journey) {
  await confirmsItsSite(page, say);
  await cvCard(page, say)
    .getByRole("button", { name: say("workspace.approveCv") })
    .click();
  await notice(page)
    .getByRole("button", { name: say("fork.fill"), exact: true })
    .click({ timeout: STEP_MS });
}

/** The person says yes to the CV, and reads its changes in the original. */
async function saysYesToCv({ page, say, shot, names }: Journey, original: string) {
  const card = await asking(page, say("approval.cvBack"));
  await shown(card.getByRole("link", { name: names.original, exact: true }));
  await shown(card.getByText(say("approval.cvBackDoes"), { exact: true }));
  await on(card, say("fork.bringConfirm"));
  await hears(page, `${say("approval.cvBack")}. ${names.original}`);
  await shot("cv-card");
  await press(card, say("fork.bringConfirm"));

  const done = feedOf(page).getByText(say("approval.usedThere"), { exact: true });
  await shown(done, { timeout: STEP_MS });
  await done.evaluate((one) => one.scrollIntoView({ block: "center" }));
  await shot("cv-used");
  await feedOf(page).getByRole("link", { name: names.original, exact: true }).last().click();
  const brought = page.locator("[data-part=cv-brought]");
  await shown(brought, { timeout: STEP_MS });
  assert.equal(shownId(page), original);
  await shown(cvCard(page, say).getByText(SUMMARY));
  await shown(cvCard(page, say).getByRole("button", { name: say("workspace.approveCv") }));
  await brought.evaluate((one) => one.scrollIntoView({ block: "center" }));
  await shot("original");
}

const LOOKS = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const satisfies readonly Look[];

for (const look of LOOKS)
  void test(
    `in ${look.language} and ${look.appearance}, the agent suggests a copy and its CV for the original, and each waits for a yes`,
    LIMIT,
    async () => {
      const { company, role } = JOBS[look.language];
      const userData = freshFolder(`thread-copy-${look.language}`);
      const turns = `${JSON.stringify({ turns: turnsIn(look.language) })}\n`;
      writeFileSync(fakeHarnessFile(userData), turns);
      const app = await startApp(userData, { ...look, looksAtOthers: true });
      const { page } = app;
      const say = messagesOf(look.language);
      const named = (its: string) =>
        say("feed.lookedName", { role: isolated(its), company: isolated(company) });
      const names = { original: named(role), copy: named(`${role} (2)`) };
      const journey = { page, say, userData, shot: shotsOf(page, look), names };
      try {
        await setPageSize(page, WIDE);
        await toCv(page, say, FORM);
        await listen(page);
        const original = shownId(page);
        await cvCard(page, say)
          .getByRole("button", { name: say("workspace.approveCv") })
          .click();
        await saysYesToCopy(journey, original);
        await goesOnInCopy(journey);
        await saysYesToCv(journey, original);
        assert.match(
          JSON.stringify(heard(userData, "ac_thread_copy")),
          /no original to use this CV in.*copied.*inOriginal/,
        );
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
