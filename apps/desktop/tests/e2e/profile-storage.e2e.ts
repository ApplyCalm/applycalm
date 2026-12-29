// My profile on the real SQLite file: a person fills it in, edits it, and finds it after a restart,
// in English and in Arabic (ENGINEERING §2.3).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { count, year } from "../../src/renderer/format.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const ENGLISH = { language: "en", appearance: "light" } as const;
const USUAL = { width: 1280, height: 800 } as const;

async function openProfile(page: Page, say: Say): Promise<void> {
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.profile") })
    .click();
  await shown(page.locator('[data-screen="profile"]'), { timeout: STEP_MS });
}

const main = (page: Page) => page.locator("[data-screen]");

// Made-up data only (AGENTS.md, rule 8).
async function addContact(page: Page, say: Say): Promise<void> {
  await page.getByRole("button", { name: say("profile.addContact") }).click();
  await page.getByRole("button", { name: say("contact.save") }).click();
  await shown(page.getByText(say("form.required")), { timeout: STEP_MS });
  await page.getByLabel(say("contact.name")).fill("Rana Example");
  await page.getByLabel(say("profile.email")).fill("rana@example.com");
  await page.getByLabel(say("profile.languages")).fill("Arabic, native\nEnglish, fluent");
  await page.getByRole("button", { name: say("contact.save") }).click();
  await shown(page.locator('[data-screen="profile"]').getByText("Rana Example"));
}

async function addJob(page: Page, say: Say, language: "en" | "ar"): Promise<void> {
  await page.getByRole("button", { name: say("profile.addJob") }).click();
  await page.getByLabel(say("job.company")).fill("Orchard Lane");
  await page.getByLabel(say("job.role")).fill("Support engineer");
  await page.getByLabel(say("job.from")).fill("٢٠٢١");
  await page.getByRole("button", { name: say("job.save") }).click();
  await shown(page.getByText(say("job.toMissing")));
  await page.getByRole("checkbox", { name: say("job.current") }).click();
  // A job held now takes no last year, so none can be typed that its save would drop.
  await shown(page.getByText(say("job.toMissing")), { state: "hidden" });
  assert.equal(await page.getByLabel(say("job.to"), { exact: true }).isDisabled(), true);
  await page.getByLabel(say("job.role")).fill("s".repeat(201));
  await page.getByRole("button", { name: say("job.save") }).click();
  await shown(page.getByText(say("form.tooLong", { max: count(200, language) })));
  await page.getByLabel(say("job.role")).fill("Support engineer");
  await page.getByRole("button", { name: say("job.save") }).click();
  const now = say("profile.toNow", { from: year(2021, language) });
  await shown(page.locator('[data-screen="profile"]').getByText(now));
}

/** Saved with a double click, which must still keep one entry. */
async function addEntry(page: Page, say: Say): Promise<void> {
  await page
    .getByRole("link", { name: say("profile.addEntryTo", { company: "Orchard Lane" }) })
    .click();
  await page.getByLabel(say("entry.name"), { exact: true }).fill("Help pages");
  await page.getByLabel(say("entry.text")).fill("Wrote the help pages.\nCut the refund tickets.");
  await page.getByLabel(say("entry.skills")).fill("Writing، SQL");
  await page.getByRole("button", { name: say("entry.save") }).dblclick();
  await shown(page.locator('[data-entry="Orchard Lane · Help pages"]'), { timeout: STEP_MS });
  assert.equal(await page.locator('[data-entry="Orchard Lane · Help pages"]').count(), 1);
}

async function editEntry(page: Page, say: Say): Promise<void> {
  await page.getByRole("link", { name: say("profile.editEntry", { entry: "Help pages" }) }).click();
  const name = page.getByLabel(say("entry.name"), { exact: true });
  assert.equal(await name.inputValue(), "Help pages");
  await name.fill("Billing help pages");
  await page.getByRole("checkbox", { name: say("entry.useInCvs") }).click();
  await page.getByRole("button", { name: say("entry.save") }).click();
  await shown(page.locator('[data-entry="Orchard Lane · Billing help pages"]'));
}

async function checkAfterRestart(page: Page, say: Say, from: string): Promise<void> {
  await openProfile(page, say);
  const profile = main(page);
  await shown(profile.getByText("Rana Example"), { timeout: STEP_MS });
  assert.equal(await page.locator("[data-part=person]").textContent(), "RRana");
  const text = (await profile.textContent()) ?? "";
  for (const fact of ["rana@example.com", "English, fluent", "Support engineer"])
    assert.match(text, new RegExp(fact), fact);
  assert.match(text, new RegExp(say("profile.toNow", { from })));
  const entry = profile.locator('[data-entry="Orchard Lane · Billing help pages"]');
  // The restart comes after every save the first run sent, so a second "Help pages" would show.
  assert.equal(await profile.locator('li[data-entry^="Orchard Lane · "]').count(), 1);
  assert.deepEqual(await entry.locator("li").allTextContents(), ["Writing", "SQL"]);
  assert.match(
    (await entry.textContent()) ?? "",
    /Wrote the help pages\.\s*Cut the refund tickets\./,
  );
  await page
    .getByRole("link", { name: say("profile.editEntry", { entry: "Billing help pages" }) })
    .click();
  const use = page.getByRole("checkbox", { name: say("entry.useInCvs") });
  assert.equal(await use.getAttribute("aria-checked"), "false");
}

for (const language of ["en", "ar"] as const) {
  void test(
    `a person fills in My profile, edits an entry, and finds it all after a restart, in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const from = year(2021, language);
      const folder = freshFolder(`profile-storage-${language}`);
      const first = await startApp(folder, { language, appearance: "light" });
      try {
        await setPageSize(first.page, USUAL);
        await openProfile(first.page, say);
        await shown(main(first.page).getByText(say("profile.noContact")));
        const person = first.page.locator("[data-part=person]");
        assert.equal(await person.textContent(), say("frame.you"));
        await addContact(first.page, say);
        await shown(person.getByText("Rana", { exact: true }), { timeout: STEP_MS });
        await addJob(first.page, say, language);
        await addEntry(first.page, say);
        await editEntry(first.page, say);
      } finally {
        await first.close();
      }
      const again = await startApp(folder);
      try {
        await setPageSize(again.page, USUAL);
        await checkAfterRestart(again.page, say, from);
      } finally {
        await again.close();
      }
    },
  );
}

void test("the main process refuses a profile message that fails its check", LIMIT, async () => {
  const app = await startApp(freshFolder("profile-refused"), ENGLISH);
  try {
    await setPageSize(app.page, USUAL);
    const refused = await app.page.evaluate(async () => {
      const { marks } = await window.applycalm.getProfile();
      const sent = [
        window.applycalm.saveContact({
          mark: marks.contact,
          name: "",
          headline: "",
          email: "",
          phone: "",
          place: "",
          notice: "",
          links: [],
          rightToWork: [],
          languages: [],
        }),
        window.applycalm.saveJob({ jobId: null, company: "A", role: "B", from: "21", to: null }),
        window.applycalm.saveEntry({
          jobId: "99",
          entryId: null,
          name: "C",
          text: "",
          skills: [],
          useInCvs: true,
        }),
      ];
      const settled = await Promise.allSettled(sent);
      return settled.map((result) => (result.status === "rejected" ? result.status : result.value));
    });
    // The last one names a job that is not there.
    assert.deepEqual(refused, ["rejected", "rejected", "gone"]);
    const say = messagesOf("en");
    await openProfile(app.page, say);
    await shown(main(app.page).getByText(say("profile.noContact")));
    assert.equal(await main(app.page).getByText("No jobs yet", { exact: false }).count(), 1);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
