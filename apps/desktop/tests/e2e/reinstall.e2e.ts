// Settings' "Reinstall needed", as T3 Code's: a Codex whose npm package lost its platform package
// says it is missing files it needs to start, and offers the vendor's guide, in English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts reinstall
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

// A picture of the page in each language, for the owner.
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "reinstall");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// The words Codex's npm package (codex-cli/bin/codex.js) throws when its platform package is gone.
const MISSING =
  "Error: Missing optional dependency @openai/codex-darwin-arm64. Reinstall Codex: npm install -g @openai/codex@latest";

/** A made-up codex on the test's PATH that writes `words` and fails, before any app server. */
function plantFailingCodex(folder: string, words: string): void {
  const path = join(providerRootOf(folder), "bin", "codex");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\necho ${JSON.stringify(words)} >&2\nexit 1\n`);
  chmodSync(path, 0o755);
}

const statusOf = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");

for (const language of ["en", "ar"] as const) {
  void test(`a Codex missing files says to reinstall it, in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const folder = freshFolder(`reinstall-${language}`);
    plantFailingCodex(folder, MISSING);
    const app = await startApp(folder, { language, appearance: "light" });
    try {
      const { page } = app;
      await page.goto("applycalm://app/index.html#settings/codex");
      const status = statusOf(page);
      await shown(status.getByText(say("settings.providers.state.codexMissingFiles")));
      const button = (key: string) => status.getByRole("button", { name: say(key), exact: true });
      // The guide opens in the person's browser, so the test sees the button and does not press it.
      await shown(button("settings.providers.openGuide"));
      assert.equal(await button("settings.providers.install").count(), 0);
      await page.screenshot({ path: join(shots, `${language}-reinstall.png`) });
    } finally {
      await app.close();
    }
  });
}

void test(
  "a Codex that fails for another reason says only that it does not answer",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("reinstall-other-failure");
    plantFailingCodex(folder, "Error: no config");
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      await page.goto("applycalm://app/index.html#settings/codex");
      const status = statusOf(page);
      await shown(status.getByText(say("settings.providers.state.codexError")));
      assert.equal(
        await status.getByText(say("settings.providers.state.codexMissingFiles")).count(),
        0,
      );
      assert.equal(await status.getByRole("button").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
