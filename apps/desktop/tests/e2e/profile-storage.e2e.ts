// My profile on the real SQLite file: a person fills it in, edits it, and finds it after a restart.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, startApp, STEP_MS, watchFront } from "./app.ts";

const neverInFront = watchFront();
const ENGLISH = { language: "en", appearance: "light" } as const;
const USUAL = { width: 1280, height: 800 } as const;

async function openProfile(page: Page): Promise<void> {
  await page.locator("[data-part=sidebar]").getByRole("link", { name: "My profile" }).click();
  await page.locator('[data-screen="profile"]').waitFor({ timeout: STEP_MS });
}

const main = (page: Page) => page.locator("[data-screen]");

// Made-up data only (AGENTS.md, rule 8).
async function addContact(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Add contact facts" }).click();
  await page.getByRole("button", { name: "Save contact facts" }).click();
  await page.getByText("Fill this in").waitFor({ timeout: STEP_MS });
  await page.getByLabel("Full name").fill("Rana Example");
  await page.getByLabel("Email").fill("rana@example.com");
  await page.getByLabel("Languages").fill("Arabic, native\nEnglish, fluent");
  await page.getByRole("button", { name: "Save contact facts" }).click();
  await page.locator('[data-screen="profile"]').getByText("Rana Example").waitFor();
}

async function addJob(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Add job" }).click();
  await page.getByLabel("Company").fill("Orchard Lane");
  await page.getByLabel("Role").fill("Support engineer");
  await page.getByLabel("From").fill("٢٠٢١");
  await page.getByRole("button", { name: "Save job" }).click();
  await page.getByText("Write the year you left, or tick I work here now").waitFor();
  await page.getByRole("checkbox", { name: "I work here now" }).click();
  await page.getByRole("button", { name: "Save job" }).click();
  await page.locator('[data-screen="profile"]').getByText("2021 to now").waitFor();
}

async function addEntry(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Add entry to Orchard Lane" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Help pages");
  await page.getByLabel("What you did").fill("Wrote the help pages for the billing page.");
  await page.getByLabel("Skills").fill("Writing، SQL");
  await page.getByRole("button", { name: "Save entry" }).click();
  await page.locator('[data-entry="Orchard Lane · Help pages"]').waitFor({ timeout: STEP_MS });
}

async function editEntry(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Edit Help pages" }).click();
  const name = page.getByLabel("Name", { exact: true });
  assert.equal(await name.inputValue(), "Help pages");
  await name.fill("Billing help pages");
  await page
    .getByRole("checkbox", { name: "Let the agent use this entry in tailored CVs" })
    .click();
  await page.getByRole("button", { name: "Save entry" }).click();
  await page.locator('[data-entry="Orchard Lane · Billing help pages"]').waitFor();
}

void test(
  "a person fills in My profile, edits an entry, and finds it all after a restart",
  LIMIT,
  async () => {
    const folder = freshFolder("profile-storage");
    const first = await startApp(folder, ENGLISH);
    try {
      await setPageSize(first.page, USUAL);
      await openProfile(first.page);
      await main(first.page).getByText("No contact facts yet").waitFor();
      await addContact(first.page);
      await addJob(first.page);
      await addEntry(first.page);
      await editEntry(first.page);
    } finally {
      await first.close();
    }
    const again = await startApp(folder);
    try {
      await setPageSize(again.page, USUAL);
      await openProfile(again.page);
      const page = main(again.page);
      await page.getByText("Rana Example").waitFor({ timeout: STEP_MS });
      const text = (await page.textContent()) ?? "";
      for (const fact of ["rana@example.com", "English, fluent", "Support engineer", "2021 to now"])
        assert.match(text, new RegExp(fact), fact);
      assert.deepEqual(
        await page.locator('[data-entry="Orchard Lane · Billing help pages"] li').allTextContents(),
        ["Writing", "SQL"],
      );
      await again.page.getByRole("link", { name: "Edit Billing help pages" }).click();
      const use = again.page.getByRole("checkbox", {
        name: "Let the agent use this entry in tailored CVs",
      });
      assert.equal(await use.getAttribute("aria-checked"), "false");
    } finally {
      await again.close();
    }
  },
);

void test("the main process refuses a profile message that fails its check", LIMIT, async () => {
  const app = await startApp(freshFolder("profile-refused"), ENGLISH);
  try {
    await setPageSize(app.page, USUAL);
    const refused = await app.page.evaluate(async () => {
      const sent = [
        window.applycalm.saveContact({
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
        window.applycalm.addJob({ company: "A", role: "B", from: "21", to: null }),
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
      return settled.map((result) => result.status);
    });
    assert.deepEqual(refused, ["rejected", "rejected", "rejected"]);
    await openProfile(app.page);
    await main(app.page).getByText("No contact facts yet").waitFor();
    assert.equal(await main(app.page).getByText("No jobs yet", { exact: false }).count(), 1);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
