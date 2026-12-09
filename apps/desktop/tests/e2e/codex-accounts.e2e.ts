// Settings' Codex accounts: the rows and pages on made-up data, reviewed in English and Arabic at
// the usual and the smallest size, and a live app that adds, renames, chooses and removes one.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import { parseSettings, type Settings } from "../../src/shared/settings.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownAt,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;

const [WORK, SIDE] = ACCOUNTS;

const detailOf = (page: Page) => page.locator("[data-part=provider-detail]");

const accountRowOf = (page: Page, say: Say, id: string) =>
  page
    .getByRole("list", { name: say("settings.providers.listLabel") })
    .locator(`a[href$="settings/codex/${id}"]`);

/** The person's own Codex, with Work running applications: the list, the Use row, the add form. */
async function ownPage(page: Page, say: Say): Promise<void> {
  await openScreen(page, "settings/codex/accounts");
  const codex = say("settings.providers.names.codex");
  for (const account of ACCOUNTS) {
    const title = say("settings.providers.accountTitle", { provider: codex, name: account.name });
    await shown(accountRowOf(page, say, account.id).filter({ hasText: title }));
  }
  const detail = detailOf(page);
  await shown(detail.getByText(say("settings.providers.runsOther", { name: WORK?.name ?? "" })));
  await shown(detail.getByRole("button", { name: say("settings.providers.useForApplications") }));
  await detail.getByRole("button", { name: say("settings.providers.addAccount") }).click();
  const form = detail.locator("[data-part=add-account-form]");
  await shown(form.getByRole("textbox", { name: say("settings.providers.accountNameLabel") }));
  await shown(form.getByRole("textbox", { name: say("settings.providers.accountHomeLabel") }));
}

/** An account's page, and the dialog its Remove opens, which Keep closes. */
async function accountPage(page: Page, say: Say, made: boolean): Promise<void> {
  const account = made ? WORK : SIDE;
  if (account === undefined) throw new Error("The preview has no such account");
  await openScreen(page, `settings/codex/${account.id}`);
  const detail = detailOf(page);
  await shown(detail.getByRole("heading", { name: account.name }));
  const name = detail.getByRole("textbox", { name: say("settings.providers.accountNameLabel") });
  await shown(name);
  assert.equal(await name.inputValue(), account.name);
  const use = made
    ? say("settings.providers.runsThis")
    : say("settings.providers.runsOther", { name: WORK?.name ?? "" });
  await shown(detail.getByText(use));
  const home = made ? say("settings.providers.homeMade") : say("settings.providers.homeNamed");
  await shown(detail.getByText(home));
  await detail.getByRole("button", { name: say("settings.providers.removeAccount") }).click();
  const dialog = page.getByRole("alertdialog", {
    name: say("settings.providers.removeTitle", { name: account.name }),
  });
  await shown(dialog);
  const what = made ? say("settings.providers.removeMade") : say("settings.providers.removeNamed");
  await shown(dialog.getByText(what));
  // A folder the person picked stays, so nothing is lost and the dialog does not say so.
  assert.equal(await dialog.getByText(say("remove.final")).count(), made ? 1 : 0);
  await dialog.getByRole("button", { name: say("remove.cancel") }).click();
  await shown(dialog, { state: "hidden" });
}

async function previewsIn(language: "en" | "ar"): Promise<void> {
  const say = messagesOf(language);
  const app = await startApp(freshFolder(`codex-accounts-${language}`), {
    language,
    appearance: "light",
  });
  try {
    for (const size of SIZES) {
      await setPageSize(app.page, size);
      await ownPage(app.page, say);
      await accountPage(app.page, say, true);
      await accountPage(app.page, say, false);
    }
  } finally {
    await app.close();
  }
}

void test("Codex accounts pass the design review in English", LIMIT, () => previewsIn("en"));

void test("Codex accounts pass the design review in Arabic", LIMIT, () => previewsIn("ar"));

const savedIn = (folder: string): Settings =>
  parseSettings(JSON.parse(readFileSync(join(folder, "settings.json"), "utf8")));

const accountsIn = (folder: string): readonly string[] => {
  const place = join(folder, "codex-accounts");
  return existsSync(place) ? readdirSync(place) : [];
};

/** Adds an account named `name` from the own Codex page, and gives its id from the address. */
async function addAccount(page: Page, say: Say, name: string): Promise<string> {
  const detail = detailOf(page);
  await detail.getByRole("button", { name: say("settings.providers.addAccount") }).click();
  const form = detail.locator("[data-part=add-account-form]");
  await form.getByRole("textbox", { name: say("settings.providers.accountNameLabel") }).fill(name);
  await form.getByRole("button", { name: say("settings.providers.addAccount") }).click();
  await shownAt(page, /#settings\/codex\/codex-/);
  const id = new URL(page.url()).hash.split("/")[2];
  if (id === undefined) throw new Error(`No account in ${page.url()}`);
  await shown(detail.getByRole("heading", { name }));
  return id;
}

void test(
  "live Codex accounts: add one in its own folder, rename it, run applications with it, remove it",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("codex-accounts-live");
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      await app.page.goto("applycalm://app/index.html#settings/codex");
      const id = await addAccount(app.page, say, "Work");
      // The test app has no Codex, so the sign-in Add account opens in the new home fails.
      await shown(detailOf(app.page).getByText(say("settings.providers.signInFailed")));
      const home = join(folder, "codex-accounts", id, "home");
      assert.equal(statSync(home).mode & 0o777, 0o700);
      assert.deepEqual(savedIn(folder).codexAccounts, [{ id, name: "Work" }]);
      const detail = detailOf(app.page);
      const name = detail.getByRole("textbox", {
        name: say("settings.providers.accountNameLabel"),
      });
      await name.fill("Job search");
      await detail.getByRole("button", { name: say("settings.providers.saveName") }).click();
      await shown(detail.getByRole("heading", { name: "Job search" }));
      assert.deepEqual(savedIn(folder).codexAccounts, [{ id, name: "Job search" }]);
      await detail
        .getByRole("button", { name: say("settings.providers.useForApplications") })
        .click();
      await shown(detail.getByText(say("settings.providers.runsThis")));
      assert.equal(savedIn(folder).codexAccount, id);
      await detail.getByRole("button", { name: say("settings.providers.removeAccount") }).click();
      const dialog = app.page.getByRole("alertdialog");
      await dialog.getByRole("button", { name: say("remove.confirm") }).click();
      await shownAt(app.page, /#settings\/codex$/);
      await shown(detail.getByRole("heading", { name: say("settings.providers.names.codex") }));
      assert.equal(await accountRowOf(app.page, say, id).count(), 0);
      assert.equal(existsSync(join(folder, "codex-accounts", id)), false);
      const saved = savedIn(folder);
      assert.deepEqual(saved.codexAccounts ?? [], []);
      assert.equal(saved.codexAccount, undefined);
    } finally {
      await app.close();
    }
  },
);

void test(
  "live Codex accounts: a folder not there, or in ApplyCalm's data, adds no account",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("codex-accounts-no-folder");
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      await app.page.goto("applycalm://app/index.html#settings/codex");
      const detail = detailOf(app.page);
      await detail.getByRole("button", { name: say("settings.providers.addAccount") }).click();
      const form = detail.locator("[data-part=add-account-form]");
      await form
        .getByRole("textbox", { name: say("settings.providers.accountNameLabel") })
        .fill("Side");
      const homeField = form.getByRole("textbox", {
        name: say("settings.providers.accountHomeLabel"),
      });
      await homeField.fill("/nonexistent/made-up/codex-home");
      await form.getByRole("button", { name: say("settings.providers.addAccount") }).click();
      await shown(form.getByText(say("settings.providers.noFolder")));
      // The app's data folder, where Remove deletes account folders, takes no home.
      await homeField.fill(folder);
      await form.getByRole("button", { name: say("settings.providers.addAccount") }).click();
      await shown(form.getByText(say("settings.providers.homeInData")));
      assert.deepEqual(accountsIn(folder), []);
      assert.equal(savedIn(folder).codexAccounts, undefined);
    } finally {
      await app.close();
    }
  },
);

void test(
  "live Codex accounts: a reasoning level alone offers the reset, on the person's own Codex only",
  LIMIT,
  async () => {
    if (WORK === undefined) throw new Error("The preview has no Work account");
    const say = messagesOf("en");
    const app = await startApp(freshFolder("codex-accounts-reset"), {
      language: "en",
      appearance: "light",
      codexEffort: "high",
      codexAccounts: [{ id: WORK.id, name: WORK.name }],
    });
    try {
      await app.page.goto("applycalm://app/index.html#settings/codex");
      const detail = detailOf(app.page);
      const reset = detail.getByRole("button", { name: say("settings.providers.resetCodex") });
      await shown(reset);
      // Every account runs with the person's saved settings, so an account's page has Remove only.
      await accountRowOf(app.page, say, WORK.id).click();
      await shown(detail.getByRole("heading", { name: WORK.name }));
      await shown(detail.getByRole("button", { name: say("settings.providers.removeAccount") }));
      assert.equal(await reset.count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
