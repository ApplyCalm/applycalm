// My profile's education, certifications, job edits and removals on the real SQLite file, in
// English and in Arabic (ENGINEERING §2.3), as the owner chose and approved them on 2026-12-02.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { isolated } from "../../src/renderer/format.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const profile = (page: Page) => page.locator('[data-screen="profile"]');

// Made-up data only (AGENTS.md, rule 8).
async function addJobWithEntry(page: Page, say: Say): Promise<void> {
  await page.getByRole("button", { name: say("profile.addJob") }).click();
  await page.getByLabel(say("job.company")).fill("Orchard Lane");
  await page.getByLabel(say("job.role")).fill("Support engineer");
  await page.getByLabel(say("job.from")).fill("2021");
  await page.getByRole("checkbox", { name: say("job.current") }).click();
  await page.getByRole("button", { name: say("job.save") }).click();
  await page
    .getByRole("link", { name: say("profile.addEntryTo", { company: "Orchard Lane" }) })
    .click();
  await page.getByLabel(say("entry.name"), { exact: true }).fill("Help pages");
  await page.getByRole("button", { name: say("entry.save") }).click();
  await shown(profile(page).locator('[data-entry="Orchard Lane · Help pages"]'));
}

/** A study with its last year only, and a certification given by no one named. */
async function addStudyAndCertification(page: Page, say: Say): Promise<void> {
  await page.getByRole("link", { name: say("profile.addStudy") }).click();
  await page.getByLabel(say("study.what")).fill("BSc in Computing");
  await page.getByLabel(say("study.where")).fill("Northgate College");
  await page.getByLabel(say("job.to"), { exact: true }).fill("٢٠١٩");
  await page.getByRole("button", { name: say("study.save") }).click();
  const study = profile(page).locator('[data-entry="BSc in Computing"]');
  await shown(study, { timeout: STEP_MS });
  assert.match((await study.textContent()) ?? "", /Northgate College/);
  await page.getByRole("link", { name: say("profile.addCertification") }).click();
  await page.getByRole("button", { name: say("certification.save") }).click();
  await shown(page.getByText(say("form.required")));
  await page.getByLabel(say("certification.name")).fill("Web accessibility");
  await page.getByLabel(say("certification.year")).fill("2021");
  await page.getByRole("button", { name: say("certification.save") }).click();
  await shown(profile(page).locator('[data-entry="Web accessibility"]'), { timeout: STEP_MS });
}

/** Renames the company. The job keeps its entry, which now shows under the new name. */
async function renameJob(page: Page, say: Say): Promise<void> {
  const edit = say("profile.editJob", { role: "Support engineer", company: "Orchard Lane" });
  await page.getByRole("link", { name: edit }).click();
  const company = page.getByLabel(say("job.company"));
  assert.equal(await company.inputValue(), "Orchard Lane");
  await company.fill("Orchard Lane Ltd");
  await page.getByRole("button", { name: say("job.save") }).click();
  await shown(profile(page).locator('[data-entry="Orchard Lane Ltd · Help pages"]'));
}

/**
 * An entry's and a certification's removal each ask with the name between Unicode's isolate marks,
 * written out here so that the check does not lean on the app's own helper.
 */
async function removalsNameTheirRow(page: Page, say: Say): Promise<void> {
  const rows = [
    ["Help pages", "entry.remove"],
    ["Web accessibility", "certification.remove"],
  ] as const;
  for (const [name, remove] of rows) {
    await page.getByRole("link", { name: say("profile.editEntry", { entry: name }) }).click();
    await page.getByRole("button", { name: say(remove) }).click();
    const title = say("remove.title", { name: `\u2068${name}\u2069` });
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await shown(dialog);
    await dialog.getByRole("button", { name: say("remove.cancel") }).click();
    await shown(dialog, { state: "hidden" });
    await page
      .locator("[data-part=sidebar]")
      .getByRole("link", { name: say("frame.profile") })
      .click();
    await shown(profile(page), { timeout: STEP_MS });
  }
}

/** Asks first, keeps the job on Keep, and removes it with its entry on Remove. */
async function removeJob(page: Page, say: Say): Promise<void> {
  const role = { role: "Support engineer", company: "Orchard Lane Ltd" };
  await page.getByRole("link", { name: say("profile.editJob", role) }).click();
  await page.getByRole("button", { name: say("job.remove") }).click();
  const named = { role: isolated(role.role), company: isolated(role.company) };
  const dialog = page.getByRole("alertdialog", {
    name: say("remove.jobTitle", named),
    exact: true,
  });
  await shown(dialog);
  assert.deepEqual(await dialog.locator("li").allInnerTexts(), ["Help pages"]);
  await shown(dialog.getByText(say("remove.noCvs")));
  await dialog.getByRole("button", { name: say("remove.cancel") }).click();
  await shown(dialog, { state: "hidden" });
  await page.getByRole("button", { name: say("job.remove") }).click();
  await dialog.getByRole("button", { name: say("remove.confirm") }).click();
  await shown(profile(page).getByText(say("profile.noJobs")), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a person adds education and a certification, renames a job, and removes it`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`profile-rows-${language}`), {
        language,
        appearance: "light",
      });
      try {
        await setPageSize(app.page, { width: 1280, height: 800 });
        await app.page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.profile") })
          .click();
        await shown(profile(app.page), { timeout: STEP_MS });
        await addJobWithEntry(app.page, say);
        await addStudyAndCertification(app.page, say);
        await renameJob(app.page, say);
        await removalsNameTheirRow(app.page, say);
        await removeJob(app.page, say);
        const saved = await app.page.evaluate(() => window.applycalm.getProfile());
        assert.deepEqual(
          { jobs: saved.jobs, others: saved.others, studies: saved.studies.map((s) => s.to) },
          { jobs: [], others: [], studies: [2019] },
        );
        assert.deepEqual(
          saved.certifications.map(({ name, issuer, year: given }) => [name, issuer, given]),
          [["Web accessibility", "", 2021]],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a removal that names many entries keeps them and its actions in a small window",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await startApp(freshFolder("profile-rows-long"), {
      language: "en",
      appearance: "light",
    });
    const height = 640;
    const inside = (box: { y: number; height: number } | null) =>
      box !== null && box.y >= 0 && box.y + box.height <= height;
    try {
      await setPageSize(app.page, { width: 960, height });
      const jobId = await app.page.evaluate(async () => {
        const job = { company: "Orchard Lane", role: "Support engineer", from: "2021", to: null };
        await window.applycalm.saveJob({ jobId: null, ...job });
        const added = (await window.applycalm.getProfile()).jobs.find((one) => one.from === 2021);
        if (added === undefined) throw new Error("The job was not saved.");
        const { id } = added;
        const entry = { jobId: id, entryId: null, text: "", skills: [], useInCvs: true };
        const names = Array.from({ length: 30 }, (_, n) => `Help page ${n + 1}`);
        await Promise.all(names.map((name) => window.applycalm.saveEntry({ ...entry, name })));
        return id;
      });
      await app.page.evaluate((id) => {
        location.hash = `profile/${id}/remove`;
      }, jobId);
      const dialog = app.page.getByRole("alertdialog");
      await shown(dialog, { timeout: STEP_MS });
      const confirm = dialog.getByRole("button", { name: say("remove.confirm") });
      assert.ok(inside(await confirm.boundingBox()), "Remove lies outside the window");
      const last = dialog.locator("li").last();
      await last.scrollIntoViewIfNeeded();
      assert.ok(inside(await last.boundingBox()), "The last entry cannot be scrolled into view");
      assert.ok(inside(await confirm.boundingBox()), "Remove scrolled out of the window");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
