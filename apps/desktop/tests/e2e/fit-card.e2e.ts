// The fit card through the real app (ARCHITECTURE §7, step 2): once the job's route is settled, a
// turn proposes one of the person's CVs, and the person keeps it, picks another or skips the job.
// ApplyCalm picks each turn (PROGRESS, Questions 12): a job board needs no site, Try again goes on
// with the turn that is due, and a yes while a turn works lets that turn end.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { endings, firstTurnCalls, kindsShown, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file under two names.
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CALLS = firstTurnCalls(FORM);
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];
const FILES = ["maps.pdf", "support.pdf"];
const contact = {
  fullName: "Rana Example",
  email: "rana@example.com",
  phone: null,
  location: null,
};
/** What the import's agent hands back: a CV for each file, both showing one job. */
const IMPORTED = {
  cvs: [
    ["maps.pdf", "Maps", "Map front-end engineer"],
    ["support.pdf", "Support", "Support engineer"],
  ].map(([cvFile, name, title]) => ({
    file: cvFile,
    language: "en",
    name,
    title,
    summary: "",
    contact: { ...contact, links: [] },
    entryIds: ["lumen"],
  })),
  entries: [
    {
      id: "lumen",
      type: "role",
      org: "Lumen Atlas",
      title: "Frontend engineer",
      startDate: "2021-03",
      endDate: null,
      bullets: ["Built the map renderer couriers use in 12 cities."],
      skills: ["TypeScript"],
      files: FILES,
    },
  ],
};
const REASONS = ["It leads with the support work this job asks for"];
const IMPORT_TURN = { calls: [{ name: "ac_profile_import_propose", arguments: IMPORTED }] };
/** The fit turn, which proposes Support, the second CV. */
const FIT_TURN = {
  calls: [
    { name: "ac_resume_list", arguments: {} },
    { name: "ac_resume_propose", arguments: { cv: 2, reasons: REASONS } },
  ],
};

/** The app in `language`, whose fake harness runs `turns` in order, the last one again. */
async function appWith(
  name: string,
  language: "en" | "ar",
  turns: readonly object[],
): Promise<RunningApp> {
  const userData = freshFolder(name);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  return startApp(userData, { language, appearance: "light" });
}

/** Imports the two CVs through the page's own bridge, as CV import's Save keeps them. */
async function importCvs(page: Page): Promise<void> {
  const saved = await page.evaluate(
    async ({ names, bytes }) => {
      await window.applycalm.startCvImport();
      await window.applycalm.addCvFiles(
        names.map((name) => ({ name, bytes: new Uint8Array(bytes) })),
      );
      await window.applycalm.findCvEntries();
      return window.applycalm.saveCvImport({
        cvs: [
          { file: "maps.pdf", name: "Maps", title: "Map front-end engineer" },
          { file: "support.pdf", name: "Support", title: "Support engineer" },
        ],
        contact: {},
        keep: ["lumen"],
      });
    },
    { names: FILES, bytes: CV_PDF },
  );
  assert.deepEqual(saved, { kind: "saved" });
  // The fit turn's script names Support by the id the workspace gives it.
  const cvs = await page.evaluate(() => window.applycalm.listCvs());
  assert.deepEqual(Object.fromEntries(cvs.map((cv) => [cv.name, cv.id])), {
    Maps: "1",
    Support: "2",
  });
}

/** Waits for the fit card the fit turn shows. */
async function fitCard(page: Page, say: Say) {
  const card = page.locator("article").filter({ hasText: say("fit.title") });
  await card.getByText(REASONS[0] ?? "").waitFor({ timeout: STEP_MS });
  return card;
}

/** Sends the job link, confirms the site, and waits for the fit card the next turn shows. */
async function toFitCard(page: Page, say: Say) {
  await send(page, say, LINK);
  await (
    await siteCard(page, say, FORM)
  )
    .getByRole("button", { name: say("site.confirm") })
    .click();
  return fitCard(page, say);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the fit card proposes a CV after the person's yes, and the header's Tailor and fill keeps the one picked`,
    LIMIT,
    async () => {
      const turns = [IMPORT_TURN, { calls: CALLS }, FIT_TURN];
      const app = await appWith(`fit-tailor-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        const card = await toFitCard(page, say);
        const support = card.getByRole("radio", { name: /Support/ });
        assert.equal(await support.getAttribute("aria-checked"), "true");
        await card.getByText(say("fit.proposed"), { exact: true }).waitFor();
        // The person picks Maps on the card, and the header's main action sends that one.
        await card.getByRole("radio", { name: /Maps/ }).click();
        await page
          .locator("header")
          .getByRole("button", { name: say("fit.tailor") })
          .click();
        await card.getByText(say("fit.chosen"), { exact: true }).waitFor({ timeout: STEP_MS });
        await card.locator("[data-cv]").getByText("Maps").waitFor();
        assert.deepEqual((await kindsShown(page)).slice(-2), ["fit", "cvChoice"]);
        const used = await page.evaluate(() => window.applycalm.listCvs());
        assert.deepEqual(
          used.map((cv) => [cv.name, cv.lastUsedAt !== null]),
          [
            ["Maps", true],
            ["Support", false],
          ],
        );
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, the fit card proposes a CV after the person's yes, and Skip moves the application to Archived`,
    LIMIT,
    async () => {
      const turns = [IMPORT_TURN, { calls: CALLS }, FIT_TURN];
      const app = await appWith(`fit-skip-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        const card = await toFitCard(page, say);
        await card.getByRole("button", { name: say("fit.skip") }).click();
        await card.getByText(say("fit.skipped"), { exact: true }).waitFor({ timeout: STEP_MS });
        assert.equal(await card.getByRole("radio").count(), 0);
        assert.deepEqual((await kindsShown(page)).slice(-2), ["fit", "skip"]);
        const [skipped] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(skipped?.status, "archived");
      } finally {
        await app.close();
      }
    },
  );
}

/** The first turn on a job board: no site to confirm, so it asks nothing. */
const BOARD_TURN = {
  calls: [
    ...CALLS.slice(0, 3),
    {
      name: "ac_route_propose",
      arguments: { kind: "board_only", evidence: "Only a job board lists this role." },
    },
  ],
};

void test(
  "a first turn that ends on a job board goes straight on to the fit card, with no site to confirm",
  LIMIT,
  async () => {
    const app = await appWith("fit-board", "en", [IMPORT_TURN, BOARD_TURN, FIT_TURN]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, LINK);
      await fitCard(page, say);
      assert.equal((await kindsShown(page)).includes("site"), false);
      assert.deepEqual(await endings(page), ["ended", "ended"]);
    } finally {
      await app.close();
    }
  },
);

/** Stops the turn at work with the composer's Stop, then presses Try again on the note. */
async function stopThenTryAgain(page: Page, say: Say): Promise<void> {
  await page.getByRole("button", { name: say("composer.stop") }).click({ timeout: STEP_MS });
  await page.getByText(say("run.ended.byPerson")).waitFor({ timeout: STEP_MS });
  await page.getByRole("button", { name: say("run.tryAgain") }).click();
}

void test(
  "Try again after a Stop in the fit turn proposes the CV, and reads the job and asks about the site no more",
  LIMIT,
  async () => {
    const stopped = { calls: FIT_TURN.calls.slice(0, 1), waits: true };
    const app = await appWith("fit-stop", "en", [IMPORT_TURN, { calls: CALLS }, stopped, FIT_TURN]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, LINK);
      await (
        await siteCard(page, say, FORM)
      )
        .getByRole("button", { name: say("site.confirm") })
        .click();
      await stopThenTryAgain(page, say);
      await fitCard(page, say);
      assert.equal((await kindsShown(page)).filter((kind) => kind === "site").length, 1);
      assert.deepEqual(await endings(page), ["ended", "ended: byPerson", "ended"]);
    } finally {
      await app.close();
    }
  },
);

/**
 * Reads the application until its runs hold the site ask. While a turn works, the page shows
 * only what the browser tools changed (PROGRESS, Next 43), so the card is not drawn yet.
 */
async function untilAsked(page: Page): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const asked = async (): Promise<void> => {
    if ((await kindsShown(page)).includes("site")) return;
    if (Date.now() > deadline) throw new Error("The turn asked about no site in time");
    await asked();
  };
  await asked();
}

void test(
  "a yes while the first turn still works stops nothing, and Try again goes on to the fit card",
  LIMIT,
  async () => {
    const working = { calls: CALLS, waits: true };
    const app = await appWith("fit-yes-working", "en", [IMPORT_TURN, working, FIT_TURN]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, LINK);
      await page.waitForURL(/workspace\/\d+/, { timeout: STEP_MS });
      await untilAsked(page);
      const domain = new URL(FORM).hostname;
      await page.evaluate((answer) => window.applycalm.answerSite({ ...answer, confirmed: true }), {
        application: shownId(page),
        domain,
      });
      await stopThenTryAgain(page, say);
      await fitCard(page, say);
      assert.deepEqual(await endings(page), ["ended: byPerson", "ended"]);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});
