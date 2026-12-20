import assert from "node:assert/strict";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
// The scripted Codex runs each turn in place of the fake, so its signed-out answer ends the run.
const SCRIPTED = { APPLYCALM_FAKE_HARNESS: "" } as const;
const link = "https://sample.example/jobs/7";

// Pictures of the run's end and the import's refusal at the locked file, for the owner.
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "sign-in-file",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/**
 * A Codex folder whose auth.json the person can't open. Mode 000 stands in for the file root owns
 * after `sudo codex login`, which needs no sudo here. `store` is the scripted Codex's sign-in store.
 */
function lockedHome(name: string, store?: string): { home: string; file: string } {
  const home = freshFolder(name);
  chmodSync(home, 0o700);
  const file = join(home, "auth.json");
  writeFileSync(file, "{}");
  chmodSync(file, 0o000);
  if (store !== undefined) writeFileSync(join(home, "auth-store"), store);
  return { home, file };
}

/** Opens the CV import, drops a made-up CV and presses Find entries. */
async function findEntries(page: Page, say: Say): Promise<void> {
  await page.goto("applycalm://app/index.html#cv/import");
  await dropFile(page, "lina.pdf");
  await shown(page.getByText(say("import.read"), { exact: true }), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("import.find") }).click();
}

// Scripted Codex keeps its sign-in elsewhere, so it says signed out, as Codex does at a file it
// can't read.
for (const language of ["en", "ar"] as const) {
  void test(
    `Settings names a Codex sign-in file the person can't open, and offers no Sign in, in ${language}`,
    LIMIT,
    async () => {
      const { home, file } = lockedHome(`sign-in-file-${language}`);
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

  void test(
    `a run and a CV import name a Codex sign-in file the person can't open, in ${language}`,
    LIMIT,
    async () => {
      const { home, file } = lockedHome(`sign-in-run-${language}`);
      const app = await startApp(
        freshFolder(`sign-in-run-app-${language}`),
        { language, appearance: "light", codexPath },
        { CODEX_HOME: home, ...SCRIPTED },
      );
      const { page } = app;
      const say = messagesOf(language);
      try {
        await send(page, say, link);
        await shown(page.getByText(say("run.ended.signInLocked")), { timeout: STEP_MS });
        await shown(page.getByRole("button", { name: say("run.tryAgain") }));
        await page.screenshot({ path: join(shots, `${language}-run.png`) });
        await findEntries(page, say);
        await shown(page.getByText(say("import.refused.signInLocked")), { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `${language}-import.png`) });
      } finally {
        chmodSync(file, 0o600);
        await app.close();
      }
    },
  );
}

// Codex keeps no sign-in in auth.json in keyring mode, so a locked file there is not the cause.
void test(
  "a run and Settings stay signed out when Codex keeps its sign-in in a keyring",
  LIMIT,
  async () => {
    const { home, file } = lockedHome("sign-in-keyring", "keyring");
    const app = await startApp(
      freshFolder("sign-in-keyring-app"),
      { language: "en", appearance: "light", codexPath },
      { CODEX_HOME: home, ...SCRIPTED },
    );
    const { page } = app;
    const say = messagesOf("en");
    const status = page.locator("[data-part=provider-detail] [data-part=status]");
    try {
      await send(page, say, link);
      await shown(page.getByText(say("run.ended.signedOut")), { timeout: STEP_MS });
      await findEntries(page, say);
      await shown(page.getByText(say("import.refused.signedOut")), { timeout: STEP_MS });
      await page.goto("applycalm://app/index.html#settings/codex");
      await shown(status.getByText(say("settings.providers.state.codexSignedOut")));
      await shown(page.getByRole("button", { name: say("settings.providers.signIn") }));
    } finally {
      chmodSync(file, 0o600);
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
