// A form of My profile while its save runs: what the person typed as they pressed Save is what is
// kept, so nothing can be typed until it is, and all goes on where they were when it was not.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts profile-saving
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { says } from "./close-steps.ts";
import { messagesOf } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const LIMITS = join(import.meta.dirname, "limit-main.ts");

const focused = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    return at?.getAttribute("name") ?? at?.getAttribute("data-part") ?? at?.tagName;
  });

void test(
  "a contact form takes no words while its save runs, and goes on once it failed",
  LIMIT,
  async () => {
    const look = { language: "en", appearance: "light" } as const;
    const app = await startApp(freshFolder("profile-saving"), look, { main: LIMITS });
    try {
      const { page } = app;
      const say = messagesOf("en");
      await goTo(page, "#profile/contact");
      const phone = page.getByLabel(say("profile.phone"));
      await page.getByLabel(say("contact.name")).fill("Rana Example");
      await phone.fill("+49 30 000001");

      await says(page, FAILS + CHANNELS.saveContact);
      await phone.press("Enter");
      await shown(page.getByText(say("profile.saveFailed")), { timeout: STEP_MS });
      assert.equal(await focused(page), "phone");
      await page.keyboard.type("2");
      assert.equal(await phone.inputValue(), "+49 30 0000012");

      const changed = { channel: CHANNELS.saveContact, answer: "changedSince" };
      await says(page, ANSWERS + JSON.stringify(changed));
      await phone.press("Enter");
      await shown(page.locator("[data-part=profile-clash]"), { timeout: STEP_MS });
      assert.equal(await focused(page), "profile-clash");
      await phone.fill("+49 30 000003");

      // This save gets no answer.
      await says(page, ANSWERS + JSON.stringify({ channel: CHANNELS.saveContact }));
      await phone.press("Enter");
      await page.keyboard.type("4");
      await phone.click({ force: true });
      await page.keyboard.type("5");
      assert.equal(await phone.inputValue(), "+49 30 000003");
      // The person can still leave, by the header's own link.
      await page
        .locator("form")
        .getByRole("link", { name: say("frame.profile") })
        .click();
      await shown(page.locator('[data-screen="profile"]'), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test("the set-up can be skipped while its facts are still being saved", LIMIT, async () => {
  const look = { language: "en", appearance: "light" } as const;
  const app = await startApp(freshFolder("profile-saving-setup"), look, { main: LIMITS });
  try {
    const { page } = app;
    const say = messagesOf("en");
    await goTo(page, "#setup/preferences");
    const place = page.getByLabel(say("profile.place"), { exact: true });
    await page.getByLabel(say("contact.name")).fill("Rana Example");
    await place.fill("Harbour Street");
    await says(page, ANSWERS + JSON.stringify({ channel: CHANNELS.saveSetupFacts }));
    await place.press("Enter");
    await page.keyboard.type("1");
    assert.equal(await place.inputValue(), "Harbour Street");
    await page.getByRole("button", { name: say("setup.skip"), exact: true }).click();
    await shown(place, { state: "hidden", timeout: STEP_MS });
  } finally {
    await app.close();
  }
});

void test("saving nothing over a profile made elsewhere asks for the name", LIMIT, async () => {
  const look = { language: "en", appearance: "light" } as const;
  const app = await startApp(freshFolder("profile-saving-over"), look, { main: LIMITS });
  try {
    const { page } = app;
    const say = messagesOf("en");
    await goTo(page, "#setup/preferences");
    const name = page.getByLabel(say("contact.name"));
    await name.fill("Rana Example");
    const there = { name: "Rana Sample", place: "Alexandria" };
    await page.evaluate(async (facts) => {
      const { marks } = await window.applycalm.getProfile();
      await window.applycalm.saveSetupFacts({
        ...facts,
        notice: "",
        rightToWork: [],
        languages: [],
        preferences: { roles: [], places: [], remote: false },
        mark: marks.setup,
      });
    }, there);
    await page.getByRole("button", { name: say("setup.preferences.finish") }).click();
    const over = page.getByRole("button", { name: say("cvs.clash.over") });
    await shown(over, { timeout: STEP_MS });
    await name.fill("");
    await over.click();
    await shown(page.getByText(say("form.required")), { timeout: STEP_MS });
    assert.equal(await focused(page), "name");
    const { contact } = await page.evaluate(() => window.applycalm.getProfile());
    assert.deepEqual([contact?.name, contact?.place], [there.name, there.place]);
    // With the name back, the same press saves.
    await name.fill("Rana Example");
    await over.click();
    await shown(name, { state: "hidden", timeout: STEP_MS });
    const kept = await page.evaluate(() => window.applycalm.getProfile());
    assert.equal(kept.contact?.name, "Rana Example");
  } finally {
    await app.close();
  }
});

/** Whether a person sees all of `part` in the window, which the step's buttons cover the foot of. */
const seen = (part: Locator) =>
  part.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= 0 && box.bottom <= innerHeight && at !== null && element.contains(at);
  });

void test(
  "the set-up shows what stops its last step, wherever the person is in it",
  LIMIT,
  async () => {
    const look = { language: "en", appearance: "light" } as const;
    const app = await startApp(freshFolder("profile-saving-refused"), look, { main: LIMITS });
    try {
      const { page } = app;
      const say = messagesOf("en");
      await goTo(page, "#setup/preferences");
      const finish = page.getByRole("button", { name: say("setup.preferences.finish") });
      const name = page.getByLabel(say("contact.name"));
      // The name is asked for at the top, and only the job at the foot was filled in.
      await page.getByRole("checkbox", { name: say("preferences.remote") }).click();
      await finish.click();
      await shown(page.getByText(say("form.required")), { timeout: STEP_MS });
      assert.equal(await focused(page), "name");
      assert.equal(await seen(name), true);

      // An amount of pay needs its currency, which is a list and no text field.
      await name.fill("Rana Example");
      const low = page.getByLabel(say("preferences.low"));
      await low.fill("50000");
      await name.press("Enter");
      const currency = page.locator("[data-part=currency]");
      await shown(page.getByText(say("preferences.currencyMissing")), { timeout: STEP_MS });
      assert.equal(await currency.evaluate((one) => one === document.activeElement), true);
      assert.equal(await seen(currency), true);
      assert.equal(await seen(page.getByText(say("preferences.currencyMissing"))), true);

      await low.fill("");
      await says(page, FAILS + CHANNELS.saveSetupFacts);
      await name.press("Enter");
      const failed = page.getByText(say("profile.saveFailed"));
      await shown(failed, { timeout: STEP_MS });
      assert.equal(await seen(failed), true);
      assert.equal(await seen(name), true);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", () => neverInFront());
