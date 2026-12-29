// A form of My profile while its save runs: what the person typed as they pressed Save is what is
// kept, so nothing can be typed until it is, and all goes on where they were when it was not.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts profile-saving
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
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

void test("the app never came to the front while the tests ran", () => neverInFront());
