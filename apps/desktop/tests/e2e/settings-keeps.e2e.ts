// What the pages of Settings and the forms of a CV and My profile say and keep around a save, in the
// real app: a profile's name typed after an earlier save, a Remove an application held up until now,
// a failed save under its own page alone, and the focus once a CV's last entry is gone.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts settings-keeps
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { PROFILE_CHANNELS } from "../../src/shared/profile-calls.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { says } from "./close-steps.ts";
import { appWith, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { addDialog, rowOf } from "./profile-steps.ts";
import { goTo } from "./sign-steps.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const LIMITS = join(import.meta.dirname, "limit-main.ts");
const LOOK = { language: "en", appearance: "light" } as const;

/** A name saved late closes no dialog but its own, and takes no words typed meanwhile along. */
async function savesLate(page: Page, say: Say, folder: string) {
  const { dialog, field } = await addDialog(page, say);
  await holdsAnswer(page, folder, PROFILE_CHANNELS.add);
  await field.fill("Quince work");
  await field.press("Enter");
  await page.keyboard.type(" more");
  assert.equal(await field.inputValue(), "Quince work", "the form is still while it is saved");
  await dialog.getByRole("button", { name: say("commands.cancel"), exact: true }).click();
  await shown(dialog, { state: "detached" });
  await page.getByRole("button", { name: say("settings.profiles.add"), exact: true }).click();
  const next = dialog.getByRole("textbox", { name: say("settings.profiles.name") });
  await next.fill("Harbor work");
  await givesAnswer(page, PROFILE_CHANNELS.add);
  // The dialog hides the rows behind it from a screen reader, so its text finds the row.
  const saved = page.locator("[data-part=browser-profile]", { hasText: "Quince work" });
  await shown(saved, { timeout: STEP_MS });
  assert.equal(await next.inputValue(), "Harbor work");
  await next.press("Enter");
  await shown(rowOf(page, "Harbor work"), { timeout: STEP_MS });
}

/** Settings that closes and opens again still says it where the failure was. */
async function staysFailed(page: Page, say: Say) {
  const failed = page.getByText(say("settings.saveFailed"), { exact: true });
  await page.getByRole("button", { name: say("settings.close"), exact: true }).click();
  await shown(page.locator("[data-section]"), { state: "detached" });
  await openSettings(page, "general");
  assert.equal(await failed.filter({ visible: true }).count(), 0, "the Providers page failed");
  await openSettings(page, "providers");
  await shown(failed.filter({ visible: true }));
  // The person menu saves the choices that General shows.
  await page.getByRole("button", { name: say("settings.close"), exact: true }).click();
  await page.locator("[data-part=sidebar-dock] [data-part=person]").click();
  const dark = { name: say("settings.appearance.dark"), exact: true };
  await page.getByRole("option", dark).click();
  await page.keyboard.press("Escape");
  await openSettings(page, "general");
  await shown(failed.filter({ visible: true }), { timeout: STEP_MS });
}

/** CVs that cannot be read again as the window comes back stay on show, unlike on a page that opens. */
async function staysOnShow(page: Page, say: Say, folder: string) {
  await goTo(page, "#cv");
  const none = page.getByText(say("cvs.none"), { exact: true });
  await shown(none, { timeout: STEP_MS });
  await says(page, FAILS + CHANNELS.listCvs);
  // The main process hears the page's words in their order, and answers its calls in theirs.
  await holdsAnswer(page, folder, PROFILE_CHANNELS.add);
  await page.evaluate(async () => {
    dispatchEvent(new Event("focus"));
    await window.applycalm.getSettings();
    await new Promise(requestAnimationFrame);
  });
  assert.equal(await none.count(), 1);
  await goTo(page, "#answers");
  await shown(none, { state: "detached" });
  await goTo(page, "#cv");
  await shown(page.getByText(say("cvs.readFailed"), { exact: true }), { timeout: STEP_MS });
}

void test(
  "a late save, a Remove held up and a failed save each say so where they are",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("settings-keeps");
    const bin = join(providerRootOf(folder), "bin");
    mkdirSync(bin, { recursive: true });
    plantCli(bin, "grok");
    writeFileSync(join(bin, "models"), "  * grok-one (default)\n  - grok-two\n");
    const app = await startApp(folder, LOOK, { main: LIMITS });
    try {
      const { page } = app;
      await savesLate(page, say, folder);

      // An application held the profile as Remove was pressed, and is done with it by now.
      const busy = { channel: PROFILE_CHANNELS.remove, answer: "busy" };
      await says(page, ANSWERS + JSON.stringify(busy));
      const row = rowOf(page, "Quince work");
      const remove = { name: say("settings.profiles.remove"), exact: true } as const;
      await row.getByRole("button", remove).click();
      await page.getByRole("alertdialog").getByRole("button", remove).click();
      await shown(row.getByRole("alert").getByText(say("settings.profiles.wasInUse")), {
        timeout: STEP_MS,
      });

      await says(page, FAILS + CHANNELS.changeSettings);
      await page.getByRole("radio", { name: say("browser.lookDark") }).click();
      const failed = page.getByText(say("settings.saveFailed"), { exact: true });
      await shown(failed, { timeout: STEP_MS });
      await openSettings(page, "general");
      assert.equal(await failed.filter({ visible: true }).count(), 0, "General saved nothing");
      // A press that is refused, with nothing lost, leaves the word where the failure was.
      await page.getByRole("radio", { name: say("settings.appearance.dark"), exact: true }).click();
      await shown(failed.filter({ visible: true }), { timeout: STEP_MS });
      await openSettings(page, "browser");
      assert.equal(await failed.filter({ visible: true }).count(), 0, "General failed last");
      await row.getByRole("button", remove).click();
      await page.getByRole("alertdialog").getByRole("button", remove).click();
      await shown(row.getByRole("alert").getByText(say("settings.profiles.wasInUse")));
      assert.equal(await failed.filter({ visible: true }).count(), 0, "a refusal is no failure");
      await page.getByRole("radio", { name: say("browser.lookDark") }).click();
      await shown(failed.filter({ visible: true }), { timeout: STEP_MS });
      // A model of the menu, which its own row changes, is told of on the Providers page.
      await page.goto("applycalm://app/index.html#settings/grok");
      const models = page.locator("[data-part=menu-models]");
      await models.getByRole("button", { name: say("settings.menuModels.choose") }).click();
      assert.equal(await failed.filter({ visible: true }).count(), 0, "the Browser page failed");
      await models.getByRole("checkbox", { name: "grok-two" }).click();
      await shown(failed.filter({ visible: true }), { timeout: STEP_MS });
      await staysFailed(page, say);
      await staysOnShow(page, say, folder);
    } finally {
      await app.close();
    }
  },
);

void test("the focus stays with a CV's entries as the last one goes", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await appWith("settings-keeps-cv", "en", [IMPORT_TURN]);
  try {
    const { page } = app;
    await setPageSize(page, { width: 1280, height: 800 });
    await importCvs(page);
    await goTo(page, "#cv/1/edit");
    const entries = page.getByRole("group", { name: say("cvs.entries") });
    await shown(entries, { timeout: STEP_MS });
    const removes = entries.locator("li button:last-child");
    const all = await removes.count();
    assert.ok(all > 0, "the CV shows an entry");
    for (let left = all; left > 0; left--) {
      await removes.first().focus();
      await page.keyboard.press("Enter");
      await shown(removes.nth(left - 1), { state: "detached" });
    }
    await shown(entries.getByText(say("cvs.noEntries")));
    const next = page.locator("[data-part=cv-entry]");
    assert.equal(await next.evaluate((add) => add === document.activeElement), true);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
