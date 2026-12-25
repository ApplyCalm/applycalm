// Settings' Change account on Codex: offered only with an account, held while another sign-in
// runs, and replaced by the sign-in's own buttons while a change runs, in English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts change-account
import assert from "node:assert/strict";
import { mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

// A picture of each new state, in each language, for the owner.
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "change-account");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const statusOf = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");

const buttonOf = (page: Page, say: Say, key: string) =>
  statusOf(page).getByRole("button", { name: say(key) });

async function checkingAccount(page: Page, home: string, say: Say, language: string) {
  const start = buttonOf(page, say, "settings.providers.signIn");
  // It shows at once, and takes a press once the check before this one has answered.
  await shown(start.and(page.locator(":enabled")));
  unlinkSync(join(home, "hold-reply"));
  const read = join(home, "before-read");
  writeFileSync(read, "");
  try {
    // The stand-in refuses browser login and holds the account check until we release it.
    await start.click();
    const checking = statusOf(page).getByText(say("settings.providers.signInChecking"));
    await shown(checking);
    assert.equal(await buttonOf(page, say, "settings.providers.openSignIn").count(), 0);
    assert.equal(await buttonOf(page, say, "settings.providers.copySignInLink").count(), 0);
    await page.screenshot({ path: join(shots, `${language}-checking.png`) });
  } finally {
    unlinkSync(read);
  }
  await shown(statusOf(page).getByText(say("settings.providers.signInFailed")));
}

/** A Codex that needs no OpenAI sign-in runs with no account, so it has none to change. */
async function noAccount(page: Page, say: Say): Promise<void> {
  await openScreen(page, "settings/codex/no-account");
  await shown(statusOf(page).getByText(say("settings.providers.state.codexReady")));
  const change = buttonOf(page, say, "settings.providers.changeAccount");
  const signIn = buttonOf(page, say, "settings.providers.signIn");
  assert.deepEqual([await change.count(), await signIn.count()], [0, 0]);
}

const fillOf = (page: Page, say: Say) =>
  buttonOf(page, say, "settings.providers.changeAccount").evaluate(
    (button) => getComputedStyle(button).backgroundColor,
  );

/** While Work signs in, a change on the person's own Codex would cancel it, as every control waits. */
async function otherSignIn(page: Page, say: Say): Promise<void> {
  await openScreen(page, "settings");
  const free = await fillOf(page, say);
  await openScreen(page, "settings/codex/work-signing-in");
  const change = buttonOf(page, say, "settings.providers.changeAccount");
  await shown(change);
  assert.equal(await change.isDisabled(), true);
  // It looks held, as the page's other held buttons do.
  assert.notEqual(await fillOf(page, say), free);
}

/** A change shows the sign-in's page, its link and its Cancel, and no Change account. */
async function changing(page: Page, say: Say): Promise<void> {
  await openScreen(page, "settings/codex/changing-account");
  await shown(buttonOf(page, say, "settings.providers.openSignIn"));
  await shown(buttonOf(page, say, "settings.providers.copySignInLink"));
  await shown(buttonOf(page, say, "settings.providers.cancelSignIn"));
  assert.equal(await buttonOf(page, say, "settings.providers.changeAccount").count(), 0);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `Change account shows only with an account and waits on another sign-in, in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`change-account-${language}`);
      const app = await startApp(folder, { language, appearance: "light" });
      try {
        await noAccount(app.page, say);
        await app.page.screenshot({ path: join(shots, `${language}-no-account.png`) });
        await otherSignIn(app.page, say);
        await app.page.screenshot({ path: join(shots, `${language}-work-signing-in.png`) });
        await changing(app.page, say);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `reopening Settings keeps the sign-in on the right account in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`reopen-sign-in-${language}`);
      const id = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
      const home = join(folder, "codex-accounts", id, "home");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      // Codex waits before giving a browser address, so the test opens no external page.
      writeFileSync(join(home, "hold-reply"), "");
      const say = messagesOf(language);
      const app = await startApp(folder, {
        language,
        appearance: language === "en" ? "light" : "dark",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id, name: "Work" }],
      });
      try {
        const { page } = app;
        const hint = statusOf(page).getByText(say("settings.providers.signingInHint"));
        const cancel = buttonOf(page, say, "settings.providers.cancelSignIn");
        await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
        await buttonOf(page, say, "settings.providers.signIn").click();
        await shown(hint);
        await page.keyboard.press("Escape");
        await shown(page.getByRole("dialog", { name: say("frame.settings") }), { state: "hidden" });
        await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
        const work = page.locator(`a[href$="settings/codex/${id}"]`);
        await shown(work);
        assert.equal(await cancel.count(), 0);
        await work.click();
        await shown(cancel);
        assert.equal(await hint.count(), 1);
        assert.equal(await buttonOf(page, say, "settings.providers.copySignInLink").count(), 0);
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(shots, `${language}-reopened.png`) });
        await cancel.click();
        await shown(statusOf(page).getByText(say("settings.providers.signInCancelled")));
        assert.equal(await hint.count(), 0);
        await checkingAccount(page, home, say, language);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
