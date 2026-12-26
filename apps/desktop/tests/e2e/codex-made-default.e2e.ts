import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

// A made account's home can also be the default folder, when CODEX_HOME points there.
const neverInFront = watchFront();
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
// Made up, and in no shape an OpenAI key has, so no secret scanner takes it for one.
const MADE_UP_KEY = "made-up-key-0001";

const status = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");
const button = (page: Page, say: Say, key: string) =>
  // Exact, as Arabic's Sign in is part of its Cancel sign-in.
  status(page).getByRole("button", { name: say(key), exact: true });
async function ask(page: Page, say: Say) {
  await page.getByRole("button", { name: say("settings.providers.signOut"), exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await shown(dialog);
  return dialog;
}

async function setup(language: "en" | "ar") {
  const folder = freshFolder(`made-default-${language}`);
  const home = join(folder, "codex-accounts", WORK, "home");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(join(home, "test-login"), "chatgpt");
  const app = await startApp(
    folder,
    {
      language,
      appearance: language === "en" ? "light" : "dark",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: [{ id: WORK, name: "Work" }],
    },
    { CODEX_HOME: home },
  );
  await setPageSize(app.page, { width: 1280, height: 800 });
  return { app, home, say: messagesOf(language) };
}

async function open(page: Page, say: Say, account: string | null) {
  await page.locator(`a[href$="settings/codex${account === null ? "" : `/${account}`}"]`).click();
  const provider = say("settings.providers.names.codex");
  const name =
    account === null
      ? provider
      : say("settings.providers.accountTitle", { provider, name: "Work" });
  await shown(page.getByRole("heading", { name, exact: true }));
}

async function signInWithKey(page: Page, say: Say) {
  const method = status(page).locator("[data-part=codex-sign-in-method]");
  await method.click();
  await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
  await button(page, say, "settings.providers.signIn").click();
  await status(page).getByLabel(say("settings.providers.apiKeyLabel")).fill(MADE_UP_KEY);
  await button(page, say, "settings.providers.connect").click();
  await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Sign out names the account ApplyCalm made whose home is the default folder`,
    LIMIT,
    async () => {
      const { app, home, say } = await setup(language);
      const { page } = app;
      const ready = status(page).getByText(say("settings.providers.state.codexReadyChatGpt"));
      try {
        await page.goto("applycalm://app/index.html#settings/codex");
        await shown(ready);
        // Codex keeps one login in a folder, so signing out of either signs out both.
        let dialog = await ask(page, say);
        await shown(dialog.getByText("Work", { exact: true }));
        await page.keyboard.press("Escape");
        await shown(dialog, { state: "hidden" });
        await open(page, say, WORK);
        await shown(ready);
        dialog = await ask(page, say);
        await shown(dialog.getByText(say("settings.providers.names.codex"), { exact: true }));
        assert.equal(readFileSync(join(home, "test-login"), "utf8"), "chatgpt");
      } finally {
        await app.close();
      }
    },
  );
}

const orders = [
  ["the default page", null, WORK],
  ["Work's page", WORK, null],
] as const;
for (const language of ["en", "ar"] as const) {
  for (const [from, first, second] of orders) {
    void test(
      `in ${language}, signing out and in on ${from} updates the other`,
      LIMIT,
      async () => {
        const { app, home, say } = await setup(language);
        const { page } = app;
        try {
          await page.goto("applycalm://app/index.html#settings/codex");
          await open(page, say, first);
          await shown(status(page).getByText(say("settings.providers.state.codexReadyChatGpt")));
          await ask(page, say);
          await page
            .getByRole("alertdialog")
            .getByRole("button", { name: say("settings.providers.signOut"), exact: true })
            .click();
          const signedOut = status(page).getByText(say("settings.providers.state.codexSignedOut"));
          await shown(signedOut);
          assert.equal(existsSync(join(home, "test-login")), false);
          await open(page, say, second);
          await shown(signedOut);
          await signInWithKey(page, say);
          await open(page, say, first);
          await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
        } finally {
          await app.close();
        }
      },
    );
  }
}

void test("the app never came to the front while the tests ran", neverInFront);
