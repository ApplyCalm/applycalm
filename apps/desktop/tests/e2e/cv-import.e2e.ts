// CV import through the real app, in English and in Arabic (ENGINEERING §2.3): the person drops a
// CV, the fake harness hands back what it holds, the person unticks an entry and presses Save, and
// My profile holds the rest (ARCHITECTURE §7, step 1).
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file.
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];

/** What the agent hands back for one dropped file, named as the person's computer names it. */
function proposal(file: string) {
  const entry = { startDate: null, endDate: null, bullets: [], skills: [], files: [file] };
  return {
    cvs: [
      {
        file,
        language: "en",
        name: "Support",
        title: "Support engineer",
        summary: "",
        contact: {
          fullName: "Rana Example",
          email: "rana@example.com",
          phone: null,
          location: null,
          links: [],
        },
        entryIds: ["orchard", "help", "refunds", "degree"],
      },
    ],
    entries: [
      {
        ...entry,
        id: "orchard",
        type: "role",
        org: "Orchard Lane",
        title: "Support engineer",
        startDate: "2021-03",
      },
      {
        ...entry,
        id: "help",
        type: "project",
        org: "Orchard Lane",
        title: "Help pages",
        bullets: ["Wrote the help pages people read first."],
        skills: ["Writing"],
      },
      {
        ...entry,
        id: "refunds",
        type: "achievement",
        org: "Orchard Lane",
        title: "Refund tickets",
        bullets: ["Cut the refund tickets by a third."],
      },
      {
        ...entry,
        id: "degree",
        type: "education",
        org: "Northgate College",
        title: "BSc in Computing",
        startDate: "2016",
        endDate: "2019",
      },
    ],
  };
}

/** Drops one file on the import's drop zone, as a person drags it from their files. */
async function dropFile(page: Page, file: string): Promise<void> {
  await page.locator("[data-part=drop]").evaluate(
    (zone, sent) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(sent.bytes)], sent.name));
      zone.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }),
      );
    },
    { name: file, bytes: CV_PDF },
  );
}

async function importCv(page: Page, say: Say, file: string): Promise<void> {
  await setPageSize(page, { width: 1280, height: 800 });
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  await page.getByRole("button", { name: say("import.title") }).click();
  await page.locator('[data-screen="cv/import"]').waitFor({ timeout: STEP_MS });
  await dropFile(page, file);
  await page.getByText(say("import.read"), { exact: true }).waitFor({ timeout: STEP_MS });
  await page.getByRole("button", { name: say("import.find") }).click();
  await page.getByText(say("import.foundUntick"), { exact: true }).waitFor({ timeout: STEP_MS });
  await page.getByRole("heading", { name: say("import.otherEntries") }).waitFor();
  await page.getByRole("checkbox", { name: "Refund tickets" }).click();
  await page.getByRole("button", { name: say("import.save") }).click();
  await page.locator('[data-screen="profile"]').waitFor({ timeout: STEP_MS });
}

for (const [language, file] of [
  ["en", "rana.pdf"],
  ["ar", "رنا.pdf"],
] as const) {
  void test(
    `in ${language}, a CV dropped on the import fills My profile with what was kept`,
    LIMIT,
    async () => {
      const userData = freshFolder(`cv-import-${language}`);
      const calls = [{ name: "ac_profile_import_propose", arguments: proposal(file) }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        await importCv(app.page, messagesOf(language), file);
        const profile = await app.page.evaluate(() => window.applycalm.getProfile());
        assert.equal(profile.contact?.name, "Rana Example");
        assert.equal(profile.contact?.email, "rana@example.com");
        assert.deepEqual(
          profile.jobs.map(({ company, role, from, to, entries }) => ({
            company,
            role,
            from,
            to,
            entries: entries.map((entry) => entry.name),
          })),
          [
            {
              company: "Orchard Lane",
              role: "Support engineer",
              from: 2021,
              to: undefined,
              entries: ["Help pages"],
            },
          ],
        );
        assert.deepEqual(profile.studies, [
          { what: "BSc in Computing", where: "Northgate College", from: 2016, to: 2019 },
        ]);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
