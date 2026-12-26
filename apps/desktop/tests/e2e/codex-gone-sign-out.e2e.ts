// Codex can go while it signs out. Settings then shows it gone on every account that used it.
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "codex-33333333-1111-4111-8111-111111111111";
const OWN = "codex-22222222-2222-4222-8222-222222222222";

function sharedHome(login: string) {
  const home = realpathSync(freshFolder("shared"));
  chmodSync(home, 0o700);
  writeFileSync(join(home, "test-login"), login);
  return home;
}

/** Codex at a link it removes once it has removed the login in `home`. */
function vanishingCodex(home: string) {
  const codex = join(freshFolder("codex-bin"), "codex");
  symlinkSync(fileURLToPath(new URL("../key-codex.ts", import.meta.url)), codex);
  writeFileSync(join(home, "vanish-on-logout"), codex);
  return codex;
}

const status = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");
const row = (page: Page, id?: string) =>
  page.locator(id === undefined ? `a[href$="settings/codex"]` : `a[href$="settings/codex/${id}"]`);

async function signOut(page: Page, say: Say) {
  const name = { name: say("settings.providers.signOut"), exact: true };
  await page.getByRole("button", name).click();
  const dialog = page.getByRole("alertdialog");
  await shown(dialog);
  await dialog.getByRole("button", name).click();
  const codex = { name: say("settings.providers.names.codex") };
  await shown(status(page).getByText(say("settings.providers.state.pathMissing", codex)));
  await shown(status(page).getByText(say("settings.providers.signOutFailed")));
  // An install would not bring back a Codex at the path the person set.
  const install = { name: say("settings.providers.install"), exact: true };
  assert.equal(await status(page).getByRole("button", install).count(), 0);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a sign-out whose Codex goes shows it gone on every account`,
    LIMIT,
    async () => {
      const home = sharedHome("apiKey");
      const codex = vanishingCodex(home);
      const say = messagesOf(language);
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
      const { page } = app;
      try {
        await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
        await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
        await shown(row(page, SIDE).getByText(say("settings.providers.status.ready")));
        await signOut(page, say);
        await shown(row(page, WORK).getByText(say("settings.providers.status.missing")));
        await shown(row(page, SIDE).getByText(say("settings.providers.status.missing")));
        await shown(row(page).getByText(say("settings.providers.status.missing")));
        assert.equal(existsSync(codex), false);
        assert.equal(existsSync(join(home, "test-login")), false);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a sign-out of an account's own folder whose Codex goes shows it gone on the others",
  LIMIT,
  async () => {
    const folder = freshFolder("gone");
    const own = join(folder, "codex-accounts", OWN, "home");
    mkdirSync(own, { recursive: true, mode: 0o700 });
    writeFileSync(join(own, "test-login"), "apiKey");
    const codex = vanishingCodex(own);
    const say = messagesOf("en");
    const app = await startApp(
      folder,
      {
        language: "en",
        appearance: "light",
        codexPath: codex,
        codexAccounts: [
          { id: OWN, name: "Personal" },
          { id: WORK, name: "Work", home: sharedHome("chatgpt") },
        ],
      },
      { CODEX_HOME: freshFolder("another-default") },
    );
    const { page } = app;
    try {
      await page.goto(`applycalm://app/index.html#settings/codex/${OWN}`);
      await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
      await shown(row(page, WORK).getByText(say("settings.providers.status.ready")));
      await signOut(page, say);
      await shown(row(page, OWN).getByText(say("settings.providers.status.missing")));
      await shown(row(page, WORK).getByText(say("settings.providers.status.missing")));
      await shown(row(page).getByText(say("settings.providers.status.missing")));
      assert.equal(existsSync(codex), false);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a sign-out of the default Codex whose Codex goes shows it gone on the accounts",
  LIMIT,
  async () => {
    const folder = freshFolder("gone");
    const own = join(folder, "codex-accounts", OWN, "home");
    mkdirSync(own, { recursive: true, mode: 0o700 });
    writeFileSync(join(own, "test-login"), "chatgpt");
    const home = sharedHome("apiKey");
    const codex = vanishingCodex(home);
    const say = messagesOf("en");
    const app = await startApp(
      folder,
      {
        language: "en",
        appearance: "light",
        codexPath: codex,
        codexAccounts: [{ id: OWN, name: "Personal" }],
      },
      { CODEX_HOME: home },
    );
    const { page } = app;
    try {
      await page.goto("applycalm://app/index.html#settings/codex");
      await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
      await shown(row(page, OWN).getByText(say("settings.providers.status.ready")));
      await signOut(page, say);
      await shown(row(page).getByText(say("settings.providers.status.missing")));
      await shown(row(page, OWN).getByText(say("settings.providers.status.missing")));
      // Location no longer names the path where Codex was.
      await shown(page.locator("[data-part=location]").getByText(codex), { state: "hidden" });
      assert.equal(existsSync(codex), false);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
