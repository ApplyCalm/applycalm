// Job preferences on My profile (PRD, Journey A step 4), on the real SQLite file: the person gives
// the roles, the places and a salary, sees them, changes them and finds them after a restart.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { searchOf } from "./picker-steps.ts";

const neverInFront = watchFront();
const shots = join(dirname(fileURLToPath(import.meta.url)), "../../dist/e2e/profile-preferences");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const CONTACT = {
  name: "Rana Example",
  headline: "Support engineer",
  email: "rana@example.com",
  phone: "",
  place: "Alexandria",
  notice: "",
  links: [],
  rightToWork: [],
  languages: [],
};
const profileOf = (page: Page) => page.locator('[data-screen="profile"]');

async function openProfile(page: Page): Promise<void> {
  await page.evaluate(() => {
    location.hash = "#profile";
  });
  await shown(profileOf(page), { timeout: STEP_MS });
}

/** The year or month choice is level with the currency at both edges, with an error below it. */
async function sameFoot(page: Page): Promise<void> {
  const currency = await page.locator("[data-part=currency]").boundingBox();
  const per = await page.getByRole("radiogroup").boundingBox();
  assert.ok(currency !== null && per !== null);
  assert.ok(Math.abs(currency.y + currency.height - per.y - per.height) <= 1);
  assert.ok(Math.abs(currency.height - per.height) <= 1);
}

/** Fills the form, first with a salary that lacks its currency and has its ends turned round. */
async function give(page: Page, say: Say, shot: string): Promise<void> {
  await page.getByRole("link", { name: say("preferences.add") }).click();
  const save = page.getByRole("button", { name: say("preferences.save") });
  await shown(save);
  await page.getByLabel(say("preferences.roles")).fill("Support engineer\nHelp writer");
  await page.getByLabel(say("preferences.places")).fill("Alexandria\nCairo");
  await page.getByRole("checkbox", { name: say("preferences.remote") }).click();
  await page.locator('input[name="salaryLow"]').fill("42,000");
  await page.locator('input[name="salaryHigh"]').fill("٣٠٠٠٠");
  await save.click();
  await shown(page.getByText(say("preferences.tooLow")));
  await shown(page.getByText(say("preferences.currencyMissing")));
  await sameFoot(page);
  await attachmentShot(page, join(shots, `${shot}-problems.png`));
  await page.locator('input[name="salaryHigh"]').fill("٥٠٬٠٠٠");
  assert.equal(await page.getByText(say("preferences.tooLow")).count(), 0);
  // Both amounts empty ask for no currency, and one of them does again.
  const low = page.locator('input[name="salaryLow"]');
  const high = page.locator('input[name="salaryHigh"]');
  await low.fill("");
  await high.fill("");
  assert.equal(await page.getByText(say("preferences.currencyMissing")).count(), 0);
  await low.fill("42,000");
  await high.fill("٥٠٬٠٠٠");
  await shown(page.getByText(say("preferences.currencyMissing")));
  await page.locator("[data-part=currency]").click();
  await (await searchOf(page, say)).fill("EGP");
  await attachmentShot(page, join(shots, `${shot}-currency.png`));
  await page.getByRole("option").first().click();
  for (const gone of ["preferences.noCurrency", "preferences.currencyMissing"])
    assert.equal(await page.getByText(say(gone)).count(), 0, gone);
  await page.getByRole("radio", { name: say("preferences.month") }).click();
  await attachmentShot(page, join(shots, `${shot}-form.png`));
  await save.click();
  await shown(profileOf(page).getByText("Help writer"), { timeout: STEP_MS });
  await attachmentShot(page, join(shots, `${shot}-profile.png`));
}

const GIVEN = {
  roles: ["Support engineer", "Help writer"],
  places: ["Alexandria", "Cairo"],
  remote: true,
  salary: { low: 42_000, high: 50_000, currency: "EGP", per: "month" },
};

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `a person gives their job preferences and finds them after a restart (${language}, ${appearance})`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`preferences-${language}-${appearance}`);
      const first = await startApp(folder, { language, appearance });
      try {
        const { page } = first;
        await setPageSize(page, { width: 1280, height: 900 });
        await openProfile(page);
        assert.equal(await page.getByText(say("preferences.none")).count(), 0);
        await page.evaluate(async (contact) => {
          const { marks } = await window.applycalm.getProfile();
          await window.applycalm.saveContact({ ...contact, mark: marks.contact });
        }, CONTACT);
        await page.evaluate(() => {
          location.hash = "#applications";
        });
        await openProfile(page);
        await shown(page.getByText(say("preferences.none")));
        await attachmentShot(page, join(shots, `${language}-${appearance}-none.png`));
        await give(page, say, `${language}-${appearance}`);
      } finally {
        await first.close();
      }
      const again = await startApp(folder);
      try {
        const { page } = again;
        await openProfile(page);
        const kept = await page.evaluate(() => window.applycalm.getProfile());
        assert.deepEqual(kept.preferences, GIVEN);
        await page.getByRole("link", { name: say("preferences.edit") }).click();
        const roles = page.getByLabel(say("preferences.roles"));
        await shown(roles);
        assert.equal(await roles.inputValue(), "Support engineer\nHelp writer");
        await roles.fill("Editor");
        await page.getByRole("button", { name: say("preferences.save") }).click();
        await shown(profileOf(page).getByText("Editor"), { timeout: STEP_MS });
        const next = await page.evaluate(() => window.applycalm.getProfile());
        assert.deepEqual(next.preferences, { ...GIVEN, roles: ["Editor"] });
        assert.equal(next.contact?.email, CONTACT.email);
      } finally {
        await again.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
