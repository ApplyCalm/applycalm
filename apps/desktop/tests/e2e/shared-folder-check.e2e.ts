// Work and Side share a Codex folder. Side's own folder in ApplyCalm's data folder moves while the
// app runs. A sign-out and a sign-in through Work change the shared folder, and Side's page then
// names its own folder, as its own check says, not Work's answer.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts shared-folder-check
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "codex-33333333-1111-4111-8111-111111111111";
const PERSONAL = "codex-44444444-2222-4222-8222-222222222222";
// Made up, and in no shape an OpenAI key has, so no secret scanner takes it for one.
const MADE_UP_KEY = "made-up-key-0001";
const shots = fileURLToPath(new URL("../../dist/e2e/shared-folder-check", import.meta.url));
mkdirSync(shots, { recursive: true });

const status = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");
const button = (page: Page, say: Say, key: string) =>
  // Exact, as Arabic's Sign in is part of its Cancel sign-in.
  status(page).getByRole("button", { name: say(key), exact: true });

/** A Codex folder signed in with a key, as only its owner may read it. */
function signedInHome(name: string) {
  const home = realpathSync(freshFolder(name));
  chmodSync(home, 0o700);
  writeFileSync(join(home, "test-login"), "apiKey");
  return home;
}

async function setup(name: string, language: "en" | "ar", personal?: string) {
  const data = freshFolder(name);
  const home = signedInHome(`${name}-home`);
  const side = join(data, "codex-accounts", SIDE);
  mkdirSync(side, { recursive: true });
  writeFileSync(join(side, "provider.json"), JSON.stringify({ name: "Side", address: null }));
  const app = await startApp(
    data,
    {
      language,
      appearance: language === "en" ? "light" : "dark",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: [
        { id: WORK, name: "Work", home },
        { id: SIDE, name: "Side", home },
        ...(personal === undefined ? [] : [{ id: PERSONAL, name: "Personal", home: personal }]),
      ],
    },
    { CODEX_HOME: freshFolder(`${name}-default`) },
  );
  await setPageSize(app.page, { width: 1280, height: 800 });
  return { app, home, side, say: messagesOf(language) };
}

/** Side's folder in ApplyCalm's data folder now leads elsewhere, so only Side can't be used. */
function moveFolder(side: string, name: string) {
  const moved = join(freshFolder(name), "side");
  renameSync(side, moved);
  symlinkSync(moved, side, "dir");
}

async function open(page: Page, account: string, name: string) {
  await page.evaluate((id) => {
    location.hash = `settings/codex/${id}`;
  }, account);
  await shown(page.getByRole("heading", { name: `Codex · ${name}`, exact: true }));
}

/** Side's page names its own moved folder, whatever the shared folder holds. */
async function sideNamesItsFolder(page: Page, say: Say) {
  await open(page, SIDE, "Side");
  const words = say("settings.providers.state.codexAccountFolderChanged");
  await shown(status(page).getByText(words), { timeout: STEP_MS });
}

async function signOut(page: Page, say: Say) {
  await button(page, say, "settings.providers.signOut").click();
  const dialog = page.getByRole("alertdialog");
  await shown(dialog);
  await dialog
    .getByRole("button", { name: say("settings.providers.signOut"), exact: true })
    .click();
  await shown(status(page).getByText(say("settings.providers.state.codexSignedOut")));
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
    `in ${language}, a sign-out and a sign-in through a shared folder leave the other account's own check`,
    LIMIT,
    async () => {
      const { app, home, side, say } = await setup(`shared-check-${language}`, language);
      const { page } = app;
      const ready = say("settings.providers.state.codexReadyApiKey");
      try {
        await page.goto(`applycalm://app/index.html#settings/codex/${SIDE}`);
        await shown(status(page).getByText(ready));
        // Nothing checks Side again on its own, so only a new check can see its folder moved.
        moveFolder(side, `shared-check-moved-${language}`);
        await open(page, WORK, "Work");
        await shown(status(page).getByText(ready));
        await signOut(page, say);
        assert.equal(existsSync(join(home, "test-login")), false);
        await sideNamesItsFolder(page, say);
        await open(page, WORK, "Work");
        await signInWithKey(page, say);
        assert.equal(existsSync(join(home, "test-login")), true);
        await sideNamesItsFolder(page, say);
        await page.screenshot({ path: join(shots, `${language}.png`) });
      } finally {
        await app.close();
      }
    },
  );
}

/** Waits for the test Codex to leave `file`, as it does when it starts to hold a read. */
async function until(file: string) {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(file)) {
    if (Date.now() > deadline) throw new Error(`The test Codex did not write ${file}`);
    await setImmediate();
  }
}

void test("a sign-out leaves another account's running check to finish", LIMIT, async () => {
  const own = signedInHome("shared-check-own");
  // Personal's first read waits, and each read leaves a mark.
  writeFileSync(join(own, "before-read"), "");
  writeFileSync(join(own, "count-reads"), "");
  const { app, say } = await setup("shared-check-running", "en", own);
  const { page } = app;
  try {
    await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
    await until(join(own, "reading"));
    await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
    await signOut(page, say);
    unlinkSync(join(own, "before-read"));
    // Side checks again after Personal's check, as the main process checks one Codex at a time.
    await open(page, SIDE, "Side");
    await shown(status(page).getByText(say("settings.providers.state.codexSignedOut")));
    await open(page, PERSONAL, "Personal");
    await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
    assert.equal(readFileSync(join(own, "reads"), "utf8"), ".", "Codex read Personal once");
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
