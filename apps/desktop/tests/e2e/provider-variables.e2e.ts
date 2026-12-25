// A saved variable of a provider's tool, changed by keyboard in Settings, on stand-in tools.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { LIMIT, openSettings, shown, watchFront } from "./app.ts";
import { type Computer, computer, open, until } from "./held-tools.ts";
import {
  addVariable,
  KEY,
  leaveRow,
  look,
  nameOf,
  pageOf,
  press,
  readSettings,
  saved,
  savedValue,
  say,
  valueOf,
  variable,
} from "./own-setup-steps.ts";

after(watchFront());
const NEXT = "made-up-next-value";

const secretsOf = ({ folder }: Computer) =>
  readFileSync(join(folder, "provider-secrets.json"), "utf8");

/** Claude Code's page with one locked variable, saved and left. */
async function withLocked(page: Page, made: Computer) {
  await openSettings(page, "providers");
  await pageOf(page, "claude");
  await addVariable(page, 1, "SAMPLE_KEY", KEY);
  await saved(made, "SAMPLE_KEY");
  await leaveRow(page);
  await shown(savedValue(page, 1));
}

void test("a locked variable is renamed and unlocked once its value is typed", LIMIT, async () => {
  const made = computer("variable-keys");
  const app = await open(made, look);
  const { page } = app;
  try {
    await withLocked(page, made);
    const before = secretsOf(made);
    await valueOf(page, 1).fill(NEXT);
    // Back over Remove to the name. The value is saved on the way and stays in the row.
    await page.keyboard.press("Shift+Tab");
    await until("the next value is saved", () => secretsOf(made) !== before);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("SAMPLE_TOKEN");
    await page.keyboard.press("Enter");
    await saved(made, "SAMPLE_TOKEN");
    await until("the old name is gone", () => !secretsOf(made).includes("SAMPLE_KEY"));
    assert.ok(secretsOf(made).includes("SAMPLE_TOKEN"));
    await leaveRow(page);
    await shown(savedValue(page, 1));
    assert.equal(await nameOf(page, 1).isEditable(), false);

    const renamed = secretsOf(made);
    await valueOf(page, 1).fill(KEY);
    await page.keyboard.press("Tab");
    await until("the first value is saved again", () => secretsOf(made) !== renamed);
    await page.keyboard.press("Space");
    await saved(made, KEY);
    assert.equal(await valueOf(page, 1).getAttribute("type"), "text");
    await until("nothing is locked", () => !secretsOf(made).includes("SAMPLE_TOKEN"));
  } finally {
    await app.close();
  }
});

void test("a click on the name or on the lock does the same", LIMIT, async () => {
  const made = computer("variable-clicks");
  const app = await open(made, look);
  const { page } = app;
  try {
    await withLocked(page, made);
    const before = secretsOf(made);
    await valueOf(page, 1).fill(NEXT);
    await nameOf(page, 1).click();
    await until("the next value is saved", () => secretsOf(made) !== before);
    assert.equal(await nameOf(page, 1).isEditable(), true);
    await nameOf(page, 1).fill("SAMPLE_TOKEN");
    await nameOf(page, 1).press("Enter");
    await until("the old name is gone", () => !secretsOf(made).includes("SAMPLE_KEY"));
    await leaveRow(page);
    await shown(savedValue(page, 1));

    const lock = press(page, say("settings.providers.own.lock", { name: "SAMPLE_TOKEN" }));
    assert.equal(await lock.getAttribute("aria-disabled"), "true");
    await valueOf(page, 1).fill(KEY);
    await lock.click();
    await saved(made, KEY);
    assert.equal(await valueOf(page, 1).getAttribute("type"), "text");
    await until("nothing is locked", () => !secretsOf(made).includes("SAMPLE_TOKEN"));
  } finally {
    await app.close();
  }
});

void test("a value that was not kept, then cleared, leaves the saved one", LIMIT, async () => {
  const made = computer("variable-stays");
  const app = await open(made, look);
  const { page } = app;
  try {
    await withLocked(page, made);
    const before = secretsOf(made);
    writeFileSync(join(made.folder, "no-encryption"), "");
    await valueOf(page, 1).fill(NEXT);
    await valueOf(page, 1).press("Enter");
    await shown(variable(page, 1).getByText(say("settings.providers.own.notStored")));
    await valueOf(page, 1).fill("");
    await leaveRow(page);
    // A variable added after it goes to be saved with the same list, so that save has ended.
    await press(page, say("settings.providers.own.addVariable")).click();
    await nameOf(page, 2).fill("SAMPLE_URL");
    await nameOf(page, 2).press("Enter");
    await press(page, say("settings.providers.own.lock", { name: "SAMPLE_URL" })).click();
    await saved(made, "SAMPLE_URL");
    assert.ok(readSettings(made).includes("SAMPLE_KEY"));
    assert.equal(secretsOf(made), before);
  } finally {
    await app.close();
  }
});
