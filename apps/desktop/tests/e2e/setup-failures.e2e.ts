// What a beginner meets when the set-up's AI step goes wrong, in English and Arabic: the install
// fails, they cancel the sign-in, it never finishes, or there is no internet. Every program is a
// stand-in (setup-steps.ts).
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LIMIT, providerRootOf, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";
import { plant } from "./provider-steps.ts";
import { button, claudeOnOffer, hasTool, newPerson, openCard, toAiStep } from "./setup-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/setup-failures");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const appearance = language === "en" ? "light" : "dark";
  const start = (folder: string, cues = {}) =>
    startApp(folder, { language, appearance, setup: "welcome" }, cues);
  const shot = (name: string) => join(shots, `${language}-${name}.png`);
  // After a failure the card says what went wrong, and nothing beside it.
  const help = say("setup.ai.installHelp");
  const signedOut = (name: string) => say("settings.providers.tool.signedOut", { name });
  const install = { name: say("settings.providers.install"), exact: true };
  const signIn = { name: say("settings.providers.signIn"), exact: true };
  const cancel = { name: say("settings.providers.cancelSignIn"), exact: true };

  void test(`an install that fails can be tried again in ${language}`, LIMIT, async () => {
    const folder = newPerson(`setup-no-install-${language}`, language);
    plant(join(providerRootOf(folder), "bin", "curl"), "echo 'echo no room >&2; exit 1'");
    const app = await start(folder);
    const { page } = app;
    try {
      await toAiStep(page, say);
      const card = await openCard(page, "claude", say("setup.ai.claude"));
      await shown(card.getByText(help, { exact: true }));
      await card.getByRole("button", install).click();
      const failed = card.getByRole("alert").getByText(say("settings.providers.installFailed"));
      await shown(failed, { timeout: STEP_MS });
      assert.equal(await card.getByText(help, { exact: true }).count(), 0);
      await attachmentShot(page, shot("install"));
      claudeOnOffer(folder);
      await card.getByRole("button", install).click();
      await shown(card.getByRole("button", signIn), { timeout: STEP_MS });
      assert.equal(await failed.count(), 0);
    } finally {
      await app.close();
    }
  });

  void test(`a cancelled sign-in leaves every way open in ${language}`, LIMIT, async () => {
    const folder = newPerson(`setup-cancel-${language}`, language);
    const bin = hasTool(folder, "grok", false);
    const app = await start(folder);
    const { page } = app;
    try {
      await toAiStep(page, say);
      const card = await openCard(page, "grok", "Grok Build");
      await card.getByRole("button", signIn).click();
      await shown(card.getByText("ABCD-1234", { exact: true }), { timeout: STEP_MS });
      await card.getByRole("button", cancel).click();
      await shown(card.getByText(say("settings.providers.signInCancelled")), { timeout: STEP_MS });
      assert.equal(await card.getByText(signedOut("Grok Build")).count(), 0);
      await attachmentShot(page, shot("cancelled"));
      await card.getByRole("button", signIn).click();
      await shown(card.getByText("ABCD-1234", { exact: true }), { timeout: STEP_MS });
      writeFileSync(join(bin, "let-in"), "");
      await shown(button(page, say("setup.ai.use", { name: "Grok Build" })), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  });

  void test(`a sign-in that never finishes ends by itself in ${language}`, LIMIT, async () => {
    const folder = newPerson(`setup-expired-${language}`, language);
    hasTool(folder, "kiro", false, "kiro-cli");
    // The app waits ten minutes. This test gives it three seconds.
    const app = await start(folder, { APPLYCALM_SIGN_IN_MS: "3000" });
    const { page } = app;
    try {
      await toAiStep(page, say);
      const card = await openCard(page, "kiro", "Kiro");
      await card.getByRole("button", signIn).click();
      await shown(card.getByText(say("settings.providers.tool.expired")), { timeout: STEP_MS });
      assert.equal(await card.getByText(signedOut("Kiro")).count(), 0);
      await attachmentShot(page, shot("expired"));
      await shown(card.getByRole("button", signIn));
      await button(page, say("setup.skip")).click();
      await shown(page.locator('[data-screen="setup/cvs"]'));
    } finally {
      await app.close();
    }
  });

  void test(`with no internet the card says what to check in ${language}`, LIMIT, async () => {
    const folder = newPerson(`setup-offline-${language}`, language);
    // What curl says when it cannot reach the vendor.
    const words = "curl: (6) Could not resolve host: claude.ai";
    plant(join(providerRootOf(folder), "bin", "curl"), `echo '${words}' >&2\nexit 6`);
    const bin = hasTool(folder, "antigravity", false, "agy");
    writeFileSync(join(bin, "refuse-sign-in"), "");
    const app = await start(folder);
    const { page } = app;
    try {
      await toAiStep(page, say);
      const claude = await openCard(page, "claude", say("setup.ai.claude"));
      await claude.getByRole("button", install).click();
      const failed = claude.getByRole("alert").getByText(say("settings.providers.installFailed"));
      await shown(failed, { timeout: STEP_MS });
      await attachmentShot(page, shot("offline-install"));
      const google = await openCard(page, "antigravity", "Antigravity");
      await google.getByRole("button", signIn).click();
      const refused = say("settings.providers.tool.failed", { name: "Antigravity" });
      await shown(google.getByText(refused), { timeout: STEP_MS });
      await attachmentShot(page, shot("offline-sign-in"));
    } finally {
      await app.close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
