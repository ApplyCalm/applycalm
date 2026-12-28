// The agent picker where it is a field, as on Find jobs: it opens beside its button and never over
// it, so each pick shows there at once, and Done closes it (the owner, 2026-12-28). It keeps a
// picture of each in apps/desktop/dist/e2e/picker-done for the owner.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts picker-done
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import { agentPicker } from "./agent-menu.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";
import { buttonInSight, pressDone } from "./picker-steps.ts";

const neverInFront = watchFront();
const [WORK] = ACCOUNTS;
const shots = join(import.meta.dirname, "../../dist/e2e/picker-done");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `on Find jobs in ${language}, a pick shows on the button of the open picker, and Done keeps it`,
    LIMIT,
    async () => {
      if (WORK === undefined) throw new Error("The preview has no Work account");
      const userData = freshFolder(`picker-done-${language}`);
      const home = join(userData, "codex-accounts", WORK.id, "home");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      const say = messagesOf(language);
      const codexAccounts = [{ id: WORK.id, name: WORK.name }];
      const app = await startApp(userData, { language, appearance, codexAccounts });
      const { page } = app;
      const popup = page.locator("[data-part=agent-popup]");
      try {
        await page.goto("applycalm://app/index.html#find");
        for (const [size, name] of [
          [{ width: 1280, height: 800 }, WORK.name],
          [{ width: 960, height: 640 }, say("composer.ownCodex")],
        ] as const) {
          await setPageSize(page, size);
          const place = await agentPicker(page).boundingBox();
          await agentPicker(page).click();
          const row = popup.getByRole("option", { name, exact: true });
          await shown(row);
          assert.equal(await buttonInSight(page), true);
          // In the smallest window too, the page makes room for the whole picker.
          const tall = await popup.evaluate((found) => found.getBoundingClientRect().height);
          assert.ok(tall >= 400, `The picker is ${tall} px tall`);
          // The account's row says it all here, and the window gets no scroll bar of its own.
          const pointer = popup.getByText(say("settings.providers.modelDefault"), { exact: true });
          assert.equal(await pointer.count(), 0);
          const over = await page.evaluate(
            () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
          );
          assert.equal(over, 0);
          // An account whose models cannot be read has its row in its own tab too.
          const rail = popup.locator("[data-part=agent-providers]");
          await rail.getByRole("button", { name: new RegExp(WORK.name) }).click();
          await shown(popup.getByRole("option", { name: WORK.name, exact: true }));
          assert.equal(await popup.getByRole("option").count(), 1);
          await rail.getByRole("button", { name: say("composer.allModels") }).click();
          await row.click();
          await shown(agentPicker(page).getByText(name, { exact: true }));
          await page.screenshot({ path: join(shots, `${language}-${size.width}.png`) });
          await pressDone(page, say);
          // The page is back where it was, with what stands over the box in sight.
          assert.equal((await agentPicker(page).boundingBox())?.y, place?.y);
        }
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
