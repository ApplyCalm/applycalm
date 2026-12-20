import assert from "node:assert/strict";
import { chmodSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { appendOnlyFolder, openFolder } from "./append-only.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
const SIGN_OUT = "settings.providers.signOut";

// A folder that is gone, one that opens but can't be changed, as after `sudo codex login`, and one
// `access` passes that ApplyCalm can't save in, as Windows can refuse past what `access` checks.
const FOLDERS = {
  missing: { make: () => undefined, mend: (home: string) => mkdirSync(home, { mode: 0o700 }) },
  "read-only": {
    make: (home: string) => mkdirSync(home, { mode: 0o500 }),
    mend: (home: string) => chmodSync(home, 0o700),
  },
  "append-only": { make: appendOnlyFolder, mend: openFolder },
} as const;

for (const [kind, folder] of Object.entries(FOLDERS)) {
  for (const language of ["en", "ar"] as const) {
    void test(
      `Settings names a ${kind} default Codex folder as the problem, in ${language}`,
      LIMIT,
      async () => {
        const data = freshFolder(`default-folder-${kind}-${language}`);
        const home = join(freshFolder(`default-home-${kind}-${language}`), "codex");
        folder.make(home);
        const app = await startApp(
          data,
          { language, appearance: "light", codexPath },
          { CODEX_HOME: home },
        );
        const { page } = app;
        const say = messagesOf(language);
        const status = page.locator("[data-part=provider-detail] [data-part=status]");
        try {
          await page.goto("applycalm://app/index.html#settings/codex");
          await shown(status.getByText(say("settings.providers.state.codexDefaultUnusable")));
          // ApplyCalm started no Codex in the folder, so Codex did not fail a check.
          assert.equal(
            await status.getByText(say("settings.providers.state.codexError")).count(),
            0,
          );
          folder.mend(home);
          await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
          await shown(status.getByText(say("settings.providers.state.codexSignedOut")));
        } finally {
          await app.close();
        }
      },
    );
  }
}

void test("Sign out names a default Codex folder removed after the check", LIMIT, async () => {
  const home = realpathSync(freshFolder("default-sign-out"));
  chmodSync(home, 0o700);
  writeFileSync(join(home, "test-login"), "chatgpt");
  const app = await startApp(
    freshFolder("default-sign-out-app"),
    { language: "en", appearance: "light", codexPath },
    { CODEX_HOME: home },
  );
  const { page } = app;
  const say = messagesOf("en");
  const status = page.locator("[data-part=provider-detail] [data-part=status]");
  try {
    await page.goto("applycalm://app/index.html#settings/codex");
    await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")));
    await page.getByRole("button", { name: say(SIGN_OUT), exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await shown(dialog);
    rmSync(home, { recursive: true });
    await dialog.getByRole("button", { name: say(SIGN_OUT), exact: true }).click();
    await shown(status.getByText(say("settings.providers.state.codexDefaultUnusable")));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
