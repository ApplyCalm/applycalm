// Settings' Codex accounts: the rows and pages on made-up data, reviewed in English and Arabic at
// the usual and the smallest size, and a live app that adds, renames, chooses and removes one.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { ACCOUNTS, STILL_ADDING } from "../../src/renderer/preview/data/providers.ts";
import { parseSettings, type Settings } from "../../src/shared/settings.ts";
import { pickAgent } from "./agent-menu.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownAt,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { appendOnlyFolder, openFolder } from "./append-only.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const neverInFront = watchFront();

const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;

const [WORK, SIDE] = ACCOUNTS;

// Pictures of Add account's dialog in each language and size, for the owner.
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "add-account",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const detailOf = (page: Page) => page.locator("[data-part=provider-detail]");

const accountRowOf = (page: Page, say: Say, id: string) =>
  page
    .getByRole("list", { name: say("settings.providers.listLabel") })
    .locator(`a[href$="settings/codex/${id}"]`);

const addDialogOf = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("settings.providers.addAccountTitle") });

/** Waits until the focus is on the first element `selector` finds. */
const focusOn = (page: Page, selector: string) =>
  shownWhen(page, ({ at }) => document.activeElement === document.querySelector(String(at)), {
    at: selector,
  });

/** Opens Add account's dialog, names the account Side projects and presses Continue. */
async function addSide(page: Page, say: Say): Promise<Locator> {
  await detailOf(page)
    .getByRole("button", { name: say("settings.providers.addAccount") })
    .click();
  const dialog = addDialogOf(page, say);
  const name = dialog.getByRole("textbox", { name: say("settings.providers.accountNameLabel") });
  const home = dialog.getByRole("textbox", { name: say("settings.providers.accountHomeLabel") });
  // Each opening starts afresh: the name filled in, and no folder from the opening before.
  await shown(name);
  assert.equal(await name.inputValue(), say("settings.providers.accountNameDefault"));
  assert.equal(await home.inputValue(), "");
  await name.fill(SIDE?.name ?? "");
  await dialog.getByRole("button", { name: say("settings.providers.continueAdd") }).click();
  return page.getByRole("dialog", { name: SIDE?.name ?? "" });
}

/**
 * Add account's dialog, as T3 Code's. The preview adds nothing: it answers with its account of the
 * name typed, or else with its signed-out one, whose sign-in the dialog then shows.
 */
async function addDialog(page: Page, say: Say, label: string): Promise<void> {
  const detail = detailOf(page);
  const add = detail.getByRole("button", { name: say("settings.providers.addAccount") });
  await add.click();
  const dialog = addDialogOf(page, say);
  await shown(dialog.getByText(say("settings.providers.addAccountHelp")));
  const name = dialog.getByRole("textbox", { name: say("settings.providers.accountNameLabel") });
  await shown(name);
  assert.equal(await name.inputValue(), say("settings.providers.accountNameDefault"));
  const home = dialog.getByRole("textbox", { name: say("settings.providers.accountHomeLabel") });
  await shown(home);
  await page.screenshot({ path: join(shots, `${label}-name.png`) });
  await name.fill(SIDE?.name ?? "");
  await home.fill(SIDE?.home ?? "");
  await dialog.getByRole("button", { name: say("settings.providers.continueAdd") }).click();
  const step = page.getByRole("dialog", { name: SIDE?.name ?? "" });
  await shown(step.getByRole("button", { name: say("settings.providers.signIn") }));
  // Continue has gone with the name step, and the focus stays in the dialog.
  await shownWhen(page, () => document.activeElement?.closest("[role=dialog]") != null);
  await page.screenshot({ path: join(shots, `${label}-sign-in.png`) });
  await step.getByRole("button", { name: say("settings.providers.finishLater") }).click();
  await shown(step, { state: "hidden" });
  // A sign-in the person cancels ends the dialog, as T3 Code's `onSignInCancelled` does.
  const again = await addSide(page, say);
  await again.getByRole("button", { name: say("settings.providers.signIn") }).click();
  await again.getByRole("button", { name: say("settings.providers.cancelSignIn") }).click();
  await shown(again, { state: "hidden" });
  // An account that is signed in at once, as Work is, ends the dialog with no press.
  await add.click();
  await dialog
    .getByRole("textbox", { name: say("settings.providers.accountNameLabel") })
    .fill(WORK?.name ?? "");
  await dialog.getByRole("button", { name: say("settings.providers.continueAdd") }).click();
  // The popup takes the account's name once it is added, so it is found as the one dialog that
  // is not the Settings window.
  await shown(page.locator("[role=dialog]:not([data-page-window])"), { state: "hidden" });
}

/** The person's own Codex, with new applications on Work: the list, the way to pick, Add account. */
async function ownPage(page: Page, say: Say, label: string): Promise<void> {
  await openScreen(page, "settings/codex/accounts");
  const codex = say("settings.providers.names.codex");
  for (const account of ACCOUNTS) {
    const title = say("settings.providers.accountTitle", { provider: codex, name: account.name });
    await shown(accountRowOf(page, say, account.id).filter({ hasText: title }));
  }
  const detail = detailOf(page);
  await shown(detail.getByText(say("settings.providers.runsPick")));
  await shown(detail.getByRole("link", { name: say("settings.providers.runsOpen") }));
  await addDialog(page, say, label);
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
  // Side is signed out, so its page leads to the sign-in first.
  const use = made ? say("settings.providers.runsThis") : say("settings.providers.runsSetUp");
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
      await ownPage(app.page, say, `${language}-${size.width}`);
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

/**
 * Adds an account named `name` from the own Codex page, and gives its id from the address. The
 * page shows the account behind the dialog, which then shows the account's sign-in.
 */
async function addAccount(page: Page, say: Say, name: string): Promise<string> {
  const detail = detailOf(page);
  await detail.getByRole("button", { name: say("settings.providers.addAccount") }).click();
  const dialog = addDialogOf(page, say);
  await dialog
    .getByRole("textbox", { name: say("settings.providers.accountNameLabel") })
    .fill(name);
  await dialog.getByRole("button", { name: say("settings.providers.continueAdd") }).click();
  await shownAt(page, /#settings\/codex\/codex-/);
  const id = new URL(page.url()).hash.split("/")[2];
  if (id === undefined) throw new Error(`No account in ${page.url()}`);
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
      // The test app has no Codex, so the sign-in the dialog starts in the new home fails.
      const step = app.page.getByRole("dialog", { name: "Work" });
      await shown(step.getByText(say("settings.providers.signInFailed")));
      await step.getByRole("button", { name: say("settings.providers.finishLater") }).click();
      await shown(step, { state: "hidden" });
      // The account's page keeps what its sign-in said.
      const status = detailOf(app.page).locator("[data-part=status]");
      await shown(status.getByText(say("settings.providers.signInFailed")));
      // The button that opened the dialog has gone with the page, so the account's heading has the focus.
      await shown(detailOf(app.page).getByRole("heading", { name: "Work" }));
      await focusOn(app.page, "[data-part=provider-detail] h3");
      const home = join(folder, "codex-accounts", id, "home");
      assert.equal(statSync(home).mode & 0o777, keptMode(0o700));
      assert.deepEqual(savedIn(folder).codexAccounts, [{ id, name: "Work" }]);
      const detail = detailOf(app.page);
      const name = detail.getByRole("textbox", {
        name: say("settings.providers.accountNameLabel"),
      });
      await name.fill("Job search");
      await detail.getByRole("button", { name: say("settings.providers.saveName") }).click();
      await shown(detail.getByRole("heading", { name: "Job search" }));
      assert.deepEqual(savedIn(folder).codexAccounts, [{ id, name: "Job search" }]);
      // The test app has no Codex, so the account's page leads to its status and not further.
      await shown(detail.getByText(say("settings.providers.runsSetUp")));
      await app.page.goto("applycalm://app/index.html#workspace/new");
      await pickAgent(app.page, "Job search");
      assert.equal(savedIn(folder).codexAccount, id);
      await app.page.goto(`applycalm://app/index.html#settings/codex/${id}`);
      // It is the usual agent now, and its page says that nothing starts until it is ready.
      await shown(detail.getByText(say("settings.providers.runsNotReady")));
      await detail.getByRole("button", { name: say("settings.providers.removeAccount") }).click();
      const dialog = app.page.getByRole("alertdialog");
      await dialog.getByRole("button", { name: say("remove.confirm") }).click();
      await shownAt(app.page, /#settings\/codex$/);
      await shown(
        detail.getByRole("heading", { name: say("settings.providers.names.codex"), exact: true }),
      );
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
  "live Codex accounts: a folder not there, in ApplyCalm's data, others can change or ApplyCalm can't save in adds no account",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("codex-accounts-no-folder");
    const appendOnly = join(freshFolder("codex-accounts-append-only"), "home");
    appendOnlyFolder(appendOnly);
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      await app.page.goto("applycalm://app/index.html#settings/codex");
      const detail = detailOf(app.page);
      const add = detail.getByRole("button", { name: say("settings.providers.addAccount") });
      await add.click();
      const dialog = addDialogOf(app.page, say);
      await dialog
        .getByRole("textbox", { name: say("settings.providers.accountNameLabel") })
        .fill("Side");
      const homeField = dialog.getByRole("textbox", {
        name: say("settings.providers.accountHomeLabel"),
      });
      const next = dialog.getByRole("button", { name: say("settings.providers.continueAdd") });
      await homeField.fill("/nonexistent/made-up/codex-home");
      await next.click();
      await shown(dialog.getByText(say("settings.providers.noFolder")));
      // The app's data folder, where Remove deletes account folders, takes no home.
      await homeField.fill(folder);
      await next.click();
      await shown(dialog.getByText(say("settings.providers.homeInData")));
      // A folder others on this computer can change, where Codex would keep the sign-in.
      const shared = freshFolder("codex-accounts-shared-home");
      chmodSync(shared, 0o777);
      await homeField.fill(shared);
      await next.click();
      await shown(dialog.getByText(say("settings.providers.homeShared")));
      await dialog.screenshot({ path: join(shots, "en-shared.png") });
      // A folder `access` passes that won't let ApplyCalm's check file go, as Windows' rules can.
      await homeField.fill(appendOnly);
      await next.click();
      await shown(dialog.getByText(say("settings.providers.homeNoAccess")));
      // Cancel adds nothing, and gives the focus back to Add account.
      await dialog.getByRole("button", { name: say("settings.providers.cancelAdd") }).click();
      await shown(dialog, { state: "hidden" });
      await focusOn(app.page, "[data-part=codex-accounts] button");
      assert.deepEqual(accountsIn(folder), []);
      assert.equal(savedIn(folder).codexAccounts, undefined);
    } finally {
      await app.close();
      openFolder(appendOnly);
    }
  },
);

void test(
  "live Codex accounts: a reasoning level alone offers the reset, on the person's own Codex only",
  LIMIT,
  async () => {
    if (WORK === undefined) throw new Error("The preview has no Work account");
    const say = messagesOf("en");
    const data = freshFolder("codex-accounts-reset");
    mkdirSync(join(data, "codex-accounts", WORK.id, "home"), { recursive: true, mode: 0o700 });
    const app = await startApp(data, {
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

void test(
  "while an account is added, Escape and a press outside leave its dialog open",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await startApp(freshFolder("codex-accounts-adding"), {
      language: "en",
      appearance: "light",
    });
    try {
      await openScreen(app.page, "settings/codex/accounts");
      await detailOf(app.page)
        .getByRole("button", { name: say("settings.providers.addAccount") })
        .click();
      const dialog = addDialogOf(app.page, say);
      await dialog
        .getByRole("textbox", { name: say("settings.providers.accountNameLabel") })
        .fill(STILL_ADDING);
      await dialog.getByRole("button", { name: say("settings.providers.continueAdd") }).click();
      const adding = dialog.getByRole("button", { name: say("settings.providers.addingAccount") });
      await shown(adding);
      await app.page.keyboard.press("Escape");
      // The shade over the page, at the window's corner.
      await app.page.mouse.click(1, 1);
      await drawn(app.page);
      assert.equal(await adding.isVisible(), true);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
