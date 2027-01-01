// Keeping an entry out of CVs while a saved CV shows it, on the real SQLite file, in English and
// in Arabic (ENGINEERING §2.3). The owner chose on 2026-12-07 that the app names the CVs that
// will change and asks first. Also what a job's form and an import of files leave as the person had
// it: the months of its dates, and that it stays out of CVs.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts profile-keep-out
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { isolated } from "../../src/renderer/format.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { takeLog } from "./crash-steps.ts";
import { appWith } from "./fit-steps.ts";
import { button as named, comeBack, found as foundAll, PROPOSE, read } from "./import-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { usualAgent } from "./usual-agent.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/profile-keep-out", import.meta.url));
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file under two names.
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];
const FILES = ["maps.pdf", "support.pdf"];
const ENTRY = "Charting library";
const found = { startDate: "2021-03", endDate: null, skills: [], files: FILES };

/** A job and an entry under it. Maps shows both, and Support shows the job alone. */
const IMPORT_TURN = {
  calls: [
    {
      name: "ac_profile_import_propose",
      arguments: {
        cvs: [
          ["maps.pdf", "Maps", ["lumen", "charts"]],
          ["support.pdf", "Support", ["lumen"]],
        ].map(([file, name, entryIds]) => ({
          file,
          language: "en",
          name,
          title: "Frontend engineer",
          summary: "",
          contact: {
            fullName: "Rana Example",
            email: null,
            phone: null,
            location: null,
            links: [],
          },
          entryIds,
        })),
        entries: [
          { ...found, id: "lumen", type: "role", org: "Lumen Atlas", title: "Frontend engineer" },
          { ...found, id: "charts", type: "project", org: "Lumen Atlas", title: ENTRY },
        ].map((entry) => ({ ...entry, bullets: [`Built the ${entry.title}.`] })),
      },
    },
  ],
};

/** Each CV by its name, with the names of the entries it shows. */
const cvsOf = (page: Page) =>
  page.evaluate(async () => {
    const cvs = await window.applycalm.listCvs();
    return Object.fromEntries(cvs.map((cv) => [cv.name, cv.entries.map((entry) => entry.name)]));
  });

async function importCvs(page: Page): Promise<void> {
  const saved = await page.evaluate(
    async ({ names, bytes, to }) => {
      await window.applycalm.startCvImport("files");
      const { id } = await window.applycalm.openCvImport(null);
      await window.applycalm.addCvFiles(
        id,
        names.map((name) => ({ name, bytes: new Uint8Array(bytes) })),
      );
      await window.applycalm.findCvEntries(to);
      return window.applycalm.saveCvImport({
        cvs: [
          { file: "maps.pdf", name: "Maps", title: "Frontend engineer" },
          { file: "support.pdf", name: "Support", title: "Frontend engineer" },
        ],
        contact: {},
        keep: ["lumen", "charts"],
      });
    },
    { names: FILES, bytes: CV_PDF, to: await usualAgent(page) },
  );
  assert.deepEqual(saved, { kind: "saved", cvs: [1, 2], leftOut: [] });
  assert.deepEqual(await cvsOf(page), {
    Maps: ["Frontend engineer", ENTRY],
    Support: ["Frontend engineer"],
  });
}

const usedInCvs = (page: Page) =>
  page.evaluate(async () => {
    const profile = await window.applycalm.getProfile();
    return profile.jobs.flatMap((job) => job.entries.map((entry) => entry.useInCvs));
  });

/** Unticks the entry's use in CVs and saves, which asks with the one CV that shows it. */
async function askToKeepOut(page: Page, say: Say) {
  await page.getByRole("link", { name: say("profile.editEntry", { entry: ENTRY }) }).click();
  await page.getByRole("checkbox", { name: say("entry.useInCvs") }).click();
  await page.getByRole("button", { name: say("entry.save") }).click();
  const title = say("keepOut.title", { name: isolated(ENTRY) });
  const dialog = page.getByRole("alertdialog", { name: title });
  await shown(dialog);
  await shown(dialog.getByText(say("keepOut.cvs")));
  assert.deepEqual(await dialog.locator("li").allInnerTexts(), ["Maps"]);
  await shown(dialog.getByText(say("keepOut.final")));
  return dialog;
}

/** Runs `statement` in the workspace's own file, beside the app. */
function inFile(userData: string, statement: string): void {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec(statement);
  } finally {
    db.close();
  }
}

/** A save the disk refuses after the question leaves the person at the form's Save. */
async function refusedOnce(page: Page, say: Say, userData: string): Promise<void> {
  inFile(
    userData,
    "CREATE TRIGGER refuse BEFORE UPDATE ON experience_items BEGIN SELECT RAISE(ABORT, 'full'); END",
  );
  const save = page.getByRole("button", { name: say("entry.save") });
  await save.click();
  await page.getByRole("button", { name: say("keepOut.confirm") }).click();
  await shown(page.getByText(say("profile.saveFailed")), { timeout: STEP_MS });
  assert.equal(await save.evaluate((button) => button === document.activeElement), true);
  inFile(userData, "DROP TRIGGER refuse");
  takeLog(userData, "keep-out-refused");
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, keeping an entry out of CVs names the CV that loses it and asks first`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await appWith(`keep-out-${language}`, language, [IMPORT_TURN]);
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await importCvs(page);
        await page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.profile") })
          .click();
        await shown(page.locator('[data-screen="profile"]'), { timeout: STEP_MS });
        const dialog = await askToKeepOut(page, say);
        await dialog.getByRole("button", { name: say("keepOut.cancel") }).click();
        await shown(dialog, { state: "hidden" });
        // Cancel saved nothing, and left the form as the person had it.
        assert.deepEqual(await usedInCvs(page), [true]);
        const use = page.getByRole("checkbox", { name: say("entry.useInCvs") });
        assert.equal(await use.getAttribute("aria-checked"), "false");
        await refusedOnce(page, say, app.userData);
        await page.getByRole("button", { name: say("entry.save") }).click();
        await dialog.getByRole("button", { name: say("keepOut.confirm") }).click();
        await shown(page.locator(`[data-entry="Lumen Atlas · ${ENTRY}"]`), { timeout: STEP_MS });
        assert.deepEqual(await usedInCvs(page), [false]);
        assert.deepEqual(await cvsOf(page), {
          Maps: ["Frontend engineer"],
          Support: ["Frontend engineer"],
        });
      } finally {
        await app.close();
      }
    },
  );
}

const SHOP = { company: "Harbor Books", role: "Bookseller" };
const HEAD = "Head bookseller";
const LIST = "Winter reading list";

/** A file with a new line on the job in the shop, and a job My profile does not have. */
const ADDS = {
  name: PROPOSE.name,
  arguments: {
    cvs: PROPOSE.arguments.cvs.map((cv) => ({ ...cv, entryIds: ["shop", "list", "library"] })),
    entries: PROPOSE.arguments.entries.flatMap((job) => [
      { ...job, title: HEAD },
      { ...job, id: "list", type: "project", title: LIST, startDate: null, endDate: null },
      { ...job, id: "library", org: "Mill Library", title: "Librarian", bullets: ["Ran it."] },
    ]),
  },
};

/** Each row of My profile: its name, its dates and whether CVs may show it. */
function rowsIn(userData: string) {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE), { readOnly: true });
  try {
    const rows = "SELECT title, start_date, end_date, use_in_cvs FROM experience_items ORDER BY id";
    return db.prepare(rows).all().map(Object.values);
  } finally {
    db.close();
  }
}

/** Gives the job another title in its form, which shows the years of its dates alone. */
async function renameJob(page: Page, say: Say): Promise<void> {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.profile") })
    .click();
  await page.getByRole("link", { name: say("profile.editJob", SHOP) }).click();
  assert.equal(await page.getByLabel(say("job.from")).inputValue(), "2019");
  await page.getByLabel(say("job.role")).fill(HEAD);
  await page.getByRole("button", { name: say("job.save") }).click();
  const renamed = say("profile.editJob", { ...SHOP, role: HEAD });
  await shown(page.getByRole("link", { name: renamed }), { timeout: STEP_MS });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} and ${appearance}, a job kept out of CVs keeps its months, and a file's new line stays out with it`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const turns = [{ calls: [ADDS] }];
      const app = await appWith(`keep-job-${language}`, language, turns, appearance);
      const { page, userData } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await page.evaluate(
          (job) => window.applycalm.saveJob({ jobId: null, ...job, from: "2019", to: "2021" }),
          SHOP,
        );
        // The form takes no month and has no tick for a whole job, so the file gets both here.
        const dated = "start_date = '2019-04', end_date = '2021-09', use_in_cvs = 0";
        inFile(userData, `UPDATE experience_items SET ${dated}`);
        await renameJob(page, say);
        const job = [HEAD, "2019-04", "2021-09", 0];
        assert.deepEqual(rowsIn(userData), [job]);

        await comeBack(page, say);
        await read(page, say);
        await foundAll(page, say);
        const note = page.getByText(say("import.given.keptOut"), { exact: true });
        await shown(note);
        assert.equal(await note.count(), 1);
        await note.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${language}-${appearance}-review.png`) });
        await named(page, say("import.save")).click();
        await shown(page.locator("[data-part=added]"), { timeout: STEP_MS });
        assert.deepEqual(rowsIn(userData), [
          job,
          [LIST, null, null, 0],
          ["Librarian", "2019", "2021", 1],
        ]);
        assert.deepEqual(await cvsOf(page), { Shop: ["Librarian"] });
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
