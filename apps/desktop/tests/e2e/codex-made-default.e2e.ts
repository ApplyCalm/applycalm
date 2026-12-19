import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

// A made account's home can also be the default folder, when CODEX_HOME points there.
const neverInFront = watchFront();
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";

const status = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");
async function ask(page: Page, say: Say) {
  await page.getByRole("button", { name: say("settings.providers.signOut"), exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await shown(dialog);
  return dialog;
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Sign out names the account ApplyCalm made whose home is the default folder`,
    LIMIT,
    async () => {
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
      const { page } = app;
      const say = messagesOf(language);
      const ready = status(page).getByText(say("settings.providers.state.codexReadyChatGpt"));
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await page.goto("applycalm://app/index.html#settings/codex");
        await shown(ready);
        // Codex keeps one login in a folder, so signing out of either signs out both.
        let dialog = await ask(page, say);
        await shown(dialog.getByText("Work", { exact: true }));
        await page.keyboard.press("Escape");
        await shown(dialog, { state: "hidden" });
        await page.locator(`a[href$="settings/codex/${WORK}"]`).click();
        await shown(page.getByRole("heading", { name: "Work", exact: true }));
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

void test("the app never came to the front while the tests ran", neverInFront);
