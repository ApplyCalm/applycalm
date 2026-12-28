// A job's own work on My profile, in English and in Arabic (ENGINEERING §2.3): a CV import keeps
// lines on a job itself, My profile shows them as the job's first row, and the person edits them
// and the job's skills in their own form, as the owner chose on 2026-12-07.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { count, isolated } from "../../src/renderer/format.ts";
import { WORK_TEXT_MAX } from "@applycalm/core/profile-inputs";
import type { Language } from "../../src/shared/settings.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

// Pictures of the row and its form, for a designer to read (AGENTS.md, rule 30).
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "work");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const CAFE = { org: "Lantern Cafe", role: "Barista" };
const LINES = ["Opened the cafe each morning.", "Trained two new baristas."];
const ADDED = "Ran the weekend rota.";
const MENU = { name: "Winter menu", line: "Wrote the winter drinks menu." };

/** What the agent hands back: one job with lines and skills of its own, and nothing under it. */
function proposal(file: string) {
  const contact = { fullName: "Sami Example", email: null, phone: null, location: null, links: [] };
  return {
    cvs: [
      {
        file,
        language: "en",
        name: "Cafe",
        title: CAFE.role,
        summary: "",
        contact,
        entryIds: ["cafe"],
      },
    ],
    entries: [
      {
        files: [file],
        id: "cafe",
        type: "role",
        org: CAFE.org,
        title: CAFE.role,
        startDate: "2018",
        endDate: "2020",
        bullets: LINES,
        skills: ["Latte art", "Rotas"],
      },
    ],
  };
}

async function importCv(page: Page, say: Say, file: string): Promise<void> {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  await page.getByRole("button", { name: say("cvs.add") }).click();
  await shown(page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
  await dropFile(page, file);
  await shown(page.getByText(say("import.read"), { exact: true }), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("import.find") }).click();
  await shown(page.getByText(say("import.found"), { exact: true }), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("import.save") }).click();
  // The new CV opens, with the way to My profile over it.
  const profile = page.getByRole("link", { name: say("cvs.addedProfile") });
  await shown(profile, { timeout: STEP_MS });
  await profile.click();
}

/** The job's own row on My profile, which holds the link to its form. */
function workRow(page: Page, say: Say): Locator {
  const edit = say("profile.editWork", { role: CAFE.role, company: CAFE.org });
  return page
    .locator('[data-screen="profile"] li')
    .filter({ has: page.getByRole("link", { name: edit }) });
}

/** The job's own row, with its lines and skills, and no "No entries yet" while it shows. */
async function checkRow(page: Page, say: Say, work: Work): Promise<void> {
  const row = workRow(page, say);
  await shown(row, { timeout: STEP_MS });
  // The role is set apart from the sentence around it, so its direction keeps to itself.
  const title = await row.locator("p").first().textContent();
  assert.equal(title, say("profile.workAs", { role: isolated(CAFE.role) }));
  // Each of the job's lines is a paragraph of its own, as an entry's are.
  assert.deepEqual(await row.locator("[data-part=lines] p").allInnerTexts(), work.lines);
  assert.deepEqual(await row.locator("ul > li").allTextContents(), work.skills);
  assert.equal(await page.getByText(say("profile.noEntries")).count(), 0);
}

/** Adds an entry under the job, which then shows after the job's own row. */
async function addEntry(page: Page, say: Say): Promise<void> {
  await page.getByRole("link", { name: say("profile.addEntryTo", { company: CAFE.org }) }).click();
  await shown(page.locator('[data-screen$="/new"]'), { timeout: STEP_MS });
  await page.getByLabel(say("entry.name")).fill(MENU.name);
  await page.getByLabel(say("entry.text")).fill(MENU.line);
  await page.getByRole("button", { name: say("entry.save") }).click();
  const rows = workRow(page, say).locator("xpath=../li");
  await shown(rows.nth(1), { timeout: STEP_MS });
  assert.equal(await rows.count(), 2);
  assert.equal(await rows.nth(1).getAttribute("data-entry"), `${CAFE.org} · ${MENU.name}`);
}

interface Work {
  readonly lines: readonly string[];
  readonly skills: readonly string[];
}

/**
 * Opens the row's form, filled with the job's lines and skills. Text past the form's limit names
 * that limit, and then the form saves a line more.
 */
async function editWork(page: Page, say: Say, language: Language): Promise<void> {
  const edit = say("profile.editWork", { role: CAFE.role, company: CAFE.org });
  await page.getByRole("link", { name: edit }).click();
  await shown(page.locator('[data-screen$="/work"]'), { timeout: STEP_MS });
  const text = page.getByLabel(say("entry.text"));
  assert.equal(await text.inputValue(), LINES.join("\n"));
  const skills = page.getByLabel(say("entry.skills"));
  assert.equal(await skills.inputValue(), "Latte art, Rotas");
  await page.screenshot({ path: join(shots, `${language}-form.png`) });
  await text.fill("a".repeat(WORK_TEXT_MAX + 1));
  await page.getByRole("button", { name: say("work.save") }).click();
  const tooLong = say("form.tooLong", { max: count(WORK_TEXT_MAX, language) });
  await shown(page.getByText(tooLong, { exact: true }), { timeout: STEP_MS });
  await text.fill([...LINES, ADDED].join("\n"));
  await skills.fill("Latte art");
  await page.getByRole("button", { name: say("work.save") }).click();
}

for (const [language, file] of [
  ["en", "sami.pdf"],
  ["ar", "سامي.pdf"],
] as const) {
  void test(
    `in ${language}, a job's own lines show as its first row and are edited in their own form`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`profile-work-${language}`);
      const calls = [{ name: "ac_profile_import_propose", arguments: proposal(file) }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        await setPageSize(app.page, { width: 1280, height: 800 });
        await importCv(app.page, say, file);
        await checkRow(app.page, say, { lines: LINES, skills: ["Latte art", "Rotas"] });
        await app.page.screenshot({ path: join(shots, `${language}-profile.png`) });
        await editWork(app.page, say, language);
        await checkRow(app.page, say, { lines: [...LINES, ADDED], skills: ["Latte art"] });
        await addEntry(app.page, say);
        await app.page.screenshot({ path: join(shots, `${language}-with-entry.png`) });
        const [job] = (await app.page.evaluate(() => window.applycalm.getProfile())).jobs;
        assert.deepEqual(job, {
          id: job?.id,
          company: CAFE.org,
          role: CAFE.role,
          from: 2018,
          to: 2020,
          work: { text: [...LINES, ADDED].join("\n"), skills: ["Latte art"] },
          entries: [
            {
              id: job?.entries[0]?.id,
              name: MENU.name,
              text: MENU.line,
              skills: [],
              useInCvs: true,
            },
          ],
        });
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
