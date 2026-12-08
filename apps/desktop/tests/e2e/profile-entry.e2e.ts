// An entry an import wrote, on the real SQLite file, in English and in Arabic (ENGINEERING §2.3):
// My profile shows its lines one to a line, and its form saves it as the import kept it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { count } from "../../src/renderer/format.ts";
import { ENTRY_TEXT_MAX } from "../../src/shared/profile.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "profile-entry");

// A made-up CV only (AGENTS.md, rule 8), the CV engine's own test file.
const packages = join(here, "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];
const FILE = "maps.pdf";
const ENTRY = "Charting library";
const ROW = `[data-entry="Lumen Atlas · ${ENTRY}"]`;
/** Thirty lines, as many as an import keeps, and more text than a typed entry once had room for. */
const LINES = Array.from(
  { length: 30 },
  (_, at) =>
    `Shipped chart ${String(at + 1)} of the library, with its axes, legends and tooltips, tested on the slow phones couriers carry, and wrote its page in the handbook.`,
);
/**
 * The lines the form saves: the most an import keeps, 30 of 1,000 characters, and none of them
 * the import's own, so a save that changed nothing shows.
 */
const LONGEST = Array.from({ length: 30 }, (_, at) => `Line ${String(at + 1)} `.padEnd(1000, "a"));
const SAVED = LONGEST.join("\n");
/** The first skill holds a comma, which the form's field also puts between two skills. */
const SKILLS = ["Maps, charts and tiles", "D3"];
/** The job's own line, which stays the job's and is no entry under it. */
const WORK = { bullets: ["Built the map renderer."], skills: [] };
const found = { startDate: "2021-03", endDate: null, files: [FILE], org: "Lumen Atlas" };

/** A job, and under it an entry with the lines and the skills above. */
const IMPORT_TURN = {
  calls: [
    {
      name: "ac_profile_import_propose",
      arguments: {
        cvs: [
          {
            file: FILE,
            language: "en",
            name: "Maps",
            title: "Frontend engineer",
            summary: "",
            contact: {
              fullName: "Rana Example",
              email: null,
              phone: null,
              location: null,
              links: [],
            },
            entryIds: ["lumen", "charts"],
          },
        ],
        entries: [
          { ...found, id: "lumen", type: "role", title: "Frontend engineer", ...WORK },
          { ...found, id: "charts", type: "project", title: ENTRY, bullets: LINES, skills: SKILLS },
        ],
      },
    },
  ],
};

async function importCv(page: Page): Promise<void> {
  const saved = await page.evaluate(
    async ({ file, bytes }) => {
      await window.applycalm.startCvImport();
      await window.applycalm.addCvFiles([{ name: file, bytes: new Uint8Array(bytes) }]);
      await window.applycalm.findCvEntries();
      return window.applycalm.saveCvImport({
        cvs: [{ file, name: "Maps", title: "Frontend engineer" }],
        contact: {},
        keep: ["lumen", "charts"],
      });
    },
    { file: FILE, bytes: CV_PDF },
  );
  assert.deepEqual(saved, { kind: "saved" });
}

/** The entry as the workspace holds it. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const profile = await window.applycalm.getProfile();
    return profile.jobs.flatMap((job) =>
      job.entries.map((entry) => ({ text: entry.text, skills: entry.skills })),
    );
  });

/**
 * Opens the entry's form, filled as the import kept the entry. One character past the form's
 * limit names that limit, and then the form saves the longest text, with its skills left as shown.
 */
async function saveAsShown(page: Page, say: Say, language: "en" | "ar"): Promise<void> {
  await page.getByRole("link", { name: say("profile.editEntry", { entry: ENTRY }) }).click();
  const text = page.getByLabel(say("entry.text"));
  await shown(text, { timeout: STEP_MS });
  assert.equal(await text.inputValue(), LINES.join("\n"));
  assert.equal(await page.getByLabel(say("entry.skills")).inputValue(), SKILLS.join(", "));
  assert.equal(SAVED.length, ENTRY_TEXT_MAX);
  await text.fill(`${SAVED}a`);
  await page.getByRole("button", { name: say("entry.save") }).click();
  const tooLong = say("form.tooLong", { max: count(ENTRY_TEXT_MAX, language) });
  await shown(page.getByText(tooLong, { exact: true }), { timeout: STEP_MS });
  await text.fill(SAVED);
  await page.getByRole("button", { name: say("entry.save") }).click();
  await shown(page.locator(ROW), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, an entry an import wrote shows a line to a line and saves as it is`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await appWith(`profile-entry-${language}`, language, [IMPORT_TURN]);
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await importCv(page);
        await page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.profile") })
          .click();
        const row = page.locator(ROW);
        await shown(row, { timeout: STEP_MS });
        // Each line is a paragraph of its own, a small gap from the next, so one that wraps
        // stays together, as the owner chose on 2026-12-08.
        const lines = row.locator("[data-part=lines]");
        assert.deepEqual(await lines.locator("p").allInnerTexts(), LINES);
        assert.equal(await lines.evaluate((list) => getComputedStyle(list).rowGap), "4px");
        assert.deepEqual(await row.locator("ul > li").allTextContents(), SKILLS);
        await page.screenshot({ path: join(shots, `${language}-profile.png`) });
        await saveAsShown(page, say, language);
        await shown(lines.getByText(LINES[0] ?? "", { exact: true }), {
          state: "detached",
          timeout: STEP_MS,
        });
        assert.deepEqual(await kept(page), [{ text: SAVED, skills: SKILLS }]);
        assert.deepEqual(await lines.locator("p").allInnerTexts(), LONGEST);
        assert.deepEqual(await row.locator("ul > li").allTextContents(), SKILLS);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
