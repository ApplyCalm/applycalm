// The set-up's Codex card for a person who added a Codex account in Settings. The card names the
// account applications use, shows its sign-in, and its button keeps it. Codex is a stand-in.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";
import { aiCard, button, onOffer, onStep, openCard } from "./setup-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/setup-codex");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const CODEX = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";

/** Opens the AI step with one of the person's own Codex and the account Work signed in. */
async function openedWith(
  name: string,
  language: "en" | "ar",
  signedIn: "own" | "work",
  installed = true,
) {
  const folder = freshFolder(name);
  const own = freshFolder(`${name}-home`);
  const work = join(folder, "codex-accounts", WORK, "home");
  mkdirSync(work, { recursive: true, mode: 0o700 });
  const home = signedIn === "own" ? own : work;
  writeFileSync(join(home, "test-login"), "apiKey");
  writeFileSync(join(home, "plain-model"), "");
  const settings = {
    language,
    appearance: language === "en" ? ("light" as const) : ("dark" as const),
    setup: "ai" as const,
    ...(installed ? { codexPath: CODEX } : {}),
    codexAccounts: [{ id: WORK, name: "Work" }],
    codexAccount: WORK,
  };
  if (!installed) onOffer(folder, CODEX, "codex");
  const app = await startApp(folder, settings, { CODEX_HOME: own });
  await setPageSize(app.page, { width: 1280, height: 800 });
  await onStep(app.page, "setup/ai", messagesOf(language)("setup.ai.title"));
  return app;
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const use = say("setup.ai.use", { name: "Codex" });

  void test(`Use Codex keeps the account its card shows in ${language}`, LIMIT, async () => {
    const app = await openedWith(`setup-codex-${language}`, language, "work");
    const { page } = app;
    try {
      await shown(button(page, use), { timeout: STEP_MS });
      const card = aiCard(page, "codex");
      await shown(card.locator("[data-part=codex-account]").getByText("Work", { exact: true }));
      await attachmentShot(page, join(shots, `${language}-work.png`));
      await button(page, use).click();
      await onStep(page, "setup/cvs", say("setup.cvs.title"));
      const settings = await page.evaluate(() => window.applycalm.changeSettings({}));
      assert.equal(settings.codexAccount, WORK);
    } finally {
      await app.close();
    }
  });
}

void test("a signed-out account is not offered as ready in ar", LIMIT, async () => {
  const say = messagesOf("ar");
  const use = say("setup.ai.use", { name: "Codex" });
  const app = await openedWith("setup-codex-out-ar", "ar", "own");
  const { page } = app;
  try {
    // Only a card that is ready opens by itself.
    await shown(aiCard(page, "codex"), { timeout: STEP_MS });
    const card = await openCard(page, "codex", "Codex");
    await shown(card.locator("[data-part=codex-account]").getByText("Work", { exact: true }));
    const signIn = { name: say("settings.providers.signIn"), exact: true };
    await shown(card.getByRole("button", signIn), { timeout: STEP_MS });
    await attachmentShot(page, join(shots, "ar-signed-out.png"));
    assert.equal(await button(page, use).count(), 0);
  } finally {
    await app.close();
  }
});

void test("Codex installed for an added account is ready in en", LIMIT, async () => {
  const say = messagesOf("en");
  const use = say("setup.ai.use", { name: "Codex" });
  const app = await openedWith("setup-codex-install-en", "en", "work", false);
  const { page } = app;
  try {
    await shown(aiCard(page, "codex"), { timeout: STEP_MS });
    const card = await openCard(page, "codex", "Codex");
    const install = { name: say("settings.providers.install"), exact: true };
    await card.getByRole("button", install).click();
    await shown(button(page, use), { timeout: STEP_MS });
    await attachmentShot(page, join(shots, "en-installed.png"));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
