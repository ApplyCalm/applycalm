// Settings' Cancel installation, as T3 Code's: it takes Install's place while the vendor's script
// runs, ends the script, and says the install was cancelled, in English and Arabic.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts install-cancel
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

// A picture of the running install and of its end, in each language, for the owner.
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "install-cancel");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** A made-up curl whose install script never ends by itself, so only the Cancel ends it. */
function plantEndlessCurl(folder: string): void {
  const path = join(providerRootOf(folder), "bin", "curl");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "#!/bin/sh\nwhile :; do sleep 0.05; done\n");
  chmodSync(path, 0o755);
}

const statusOf = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");

const buttonOf = (page: Page, name: string) =>
  statusOf(page).getByRole("button", { name, exact: true });

async function cancelIn(page: Page, say: Say, language: "en" | "ar"): Promise<void> {
  const install = buttonOf(page, say("settings.providers.install"));
  const cancel = buttonOf(page, say("settings.providers.cancelInstall"));
  await page.goto("applycalm://app/index.html#settings/claude");
  await install.click();
  await shown(cancel);
  assert.equal(await install.count(), 0);
  await page.screenshot({ path: join(shots, `${language}-installing.png`) });
  await cancel.click();
  // A cancel the person asked for is no failure, so it is said as a status, as a cancelled sign-in is.
  const said = say("settings.providers.installCancelled");
  await shown(statusOf(page).getByRole("status").getByText(said));
  await shown(install);
  assert.equal(await cancel.count(), 0);
  assert.equal(await statusOf(page).getByRole("alert").count(), 0);
  await page.screenshot({ path: join(shots, `${language}-cancelled.png`) });
}

for (const language of ["en", "ar"] as const) {
  void test(`Cancel installation ends the vendor's script, in ${language}`, LIMIT, async () => {
    const folder = freshFolder(`install-cancel-${language}`);
    plantEndlessCurl(folder);
    const app = await startApp(folder, { language, appearance: "light" });
    try {
      await cancelIn(app.page, messagesOf(language), language);
    } finally {
      await app.close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
