// A job's own work on My profile, in English and in Arabic (ENGINEERING §2.3): a CV import keeps
// lines on a job itself, My profile shows them as the job's first row, and the person edits them
// and the job's skills in their own form, as the owner chose on 2026-12-07.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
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
}

/** The job's own row, first under the job, with its lines and skills and no "No entries yet". */
async function checkRow(page: Page, say: Say, lines: readonly string[]): Promise<void> {
  const row = page.locator('[data-screen="profile"] [data-part=work]');
  await shown(row, { timeout: STEP_MS });
  // The role is set apart from the sentence around it, so its direction keeps to itself.
  const title = (await row.locator("p").first().innerText()).replaceAll(/[⁨⁩]/g, "");
  assert.equal(title, say("profile.workAs", { role: CAFE.role }));
  const text = await row.innerText();
  for (const line of lines) assert.ok(text.includes(line), text);
  assert.equal(await page.getByText(say("profile.noEntries")).count(), 0);
}

/** Opens the row's form, filled with the job's lines and skills, and saves a line more. */
async function editWork(page: Page, say: Say, language: string): Promise<void> {
  const edit = say("profile.editWork", { role: CAFE.role, company: CAFE.org });
  await page.getByRole("link", { name: edit }).click();
  await shown(page.locator('[data-screen$="/work"]'), { timeout: STEP_MS });
  const text = page.getByLabel(say("entry.text"));
  assert.equal(await text.inputValue(), LINES.join("\n"));
  const skills = page.getByLabel(say("entry.skills"));
  assert.equal(await skills.inputValue(), "Latte art, Rotas");
  await page.screenshot({ path: join(shots, `${language}-form.png`) });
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
        await checkRow(app.page, say, LINES);
        await app.page.screenshot({ path: join(shots, `${language}-profile.png`) });
        await editWork(app.page, say, language);
        await checkRow(app.page, say, [...LINES, ADDED]);
        const [job] = (await app.page.evaluate(() => window.applycalm.getProfile())).jobs;
        assert.deepEqual(job, {
          id: job?.id,
          company: CAFE.org,
          role: CAFE.role,
          from: 2018,
          to: 2020,
          work: { text: [...LINES, ADDED].join("\n"), skills: ["Latte art"] },
          entries: [],
        });
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
