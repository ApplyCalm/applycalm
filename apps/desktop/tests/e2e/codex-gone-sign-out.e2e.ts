// Codex can go while it signs out. Settings then shows it gone on every account that used it.
import assert from "node:assert/strict";
import { chmodSync, existsSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "codex-33333333-1111-4111-8111-111111111111";

async function setup(language: "en" | "ar") {
  const home = realpathSync(freshFolder("shared"));
  chmodSync(home, 0o700);
  const codex = join(freshFolder("codex-bin"), "codex");
  symlinkSync(fileURLToPath(new URL("../key-codex.ts", import.meta.url)), codex);
  const marker = join(home, "test-login");
  writeFileSync(marker, "apiKey");
  // The scripted Codex removes its link once it has removed the login.
  writeFileSync(join(home, "vanish-on-logout"), codex);
  const app = await startApp(
    freshFolder("gone"),
    {
      language,
      appearance: language === "en" ? "light" : "dark",
      codexPath: codex,
      codexAccounts: [
        { id: WORK, name: "Work", home },
        { id: SIDE, name: "Side", home },
      ],
    },
    { CODEX_HOME: freshFolder("another-default") },
  );
  return { app, codex, marker, say: messagesOf(language) };
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a sign-out whose Codex goes shows it gone on every account`,
    LIMIT,
    async () => {
      const { app, codex, marker, say } = await setup(language);
      const { page } = app;
      const status = page.locator("[data-part=provider-detail] [data-part=status]");
      const row = (id: string) => page.locator(`a[href$="settings/codex/${id}"]`);
      const signOut = { name: say("settings.providers.signOut"), exact: true };
      try {
        await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
        await shown(status.getByText(say("settings.providers.state.codexReadyApiKey")));
        await shown(row(SIDE).getByText(say("settings.providers.status.ready")));
        await page.getByRole("button", signOut).click();
        const dialog = page.getByRole("alertdialog");
        await shown(dialog);
        await dialog.getByRole("button", signOut).click();
        await shown(status.getByText(say("settings.providers.state.pathMissing")));
        await shown(status.getByText(say("settings.providers.signOutFailed")));
        await shown(row(WORK).getByText(say("settings.providers.status.missing")));
        await shown(row(SIDE).getByText(say("settings.providers.status.missing")));
        await shown(
          page
            .locator('a[href$="settings/codex"]')
            .getByText(say("settings.providers.status.missing")),
        );
        assert.equal(existsSync(codex), false);
        assert.equal(existsSync(marker), false);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
