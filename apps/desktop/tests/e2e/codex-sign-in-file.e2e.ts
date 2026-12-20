import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));

// Mode 000 stands in for the file root owns after `sudo codex login`, which needs no sudo here.
// Scripted Codex keeps its sign-in elsewhere, so it says signed out, as Codex does at a file it
// can't read.
for (const language of ["en", "ar"] as const) {
  void test(
    `Settings names a Codex sign-in file the person can't open, and offers no Sign in, in ${language}`,
    LIMIT,
    async () => {
      const home = freshFolder(`sign-in-file-${language}`);
      chmodSync(home, 0o700);
      const file = join(home, "auth.json");
      writeFileSync(file, "{}");
      chmodSync(file, 0o000);
      const app = await startApp(
        freshFolder(`sign-in-file-app-${language}`),
        { language, appearance: "light", codexPath },
        { CODEX_HOME: home },
      );
      const { page } = app;
      const say = messagesOf(language);
      const detail = page.locator("[data-part=provider-detail]");
      const status = detail.locator("[data-part=status]");
      const signIn = page.getByRole("button", { name: say("settings.providers.signIn") });
      try {
        await page.goto("applycalm://app/index.html#settings/codex");
        await shown(status.getByText(say("settings.providers.state.codexSignInLocked")));
        await shown(
          detail.getByText(say("settings.providers.status.signInLocked"), { exact: true }),
        );
        // Codex would fail to save a new sign-in over the file.
        assert.equal(await signIn.count(), 0);
        chmodSync(file, 0o600);
        await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
        await shown(status.getByText(say("settings.providers.state.codexSignedOut")));
        await shown(signIn);
      } finally {
        chmodSync(file, 0o600);
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
