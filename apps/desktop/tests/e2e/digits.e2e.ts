// The digits of an Arabic screen (ARCHITECTURE §12.2): Settings offers 0123 and ٠١٢٣ where the
// language has both, every page then writes its numbers so, and a restart keeps the choice.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(dirname(fileURLToPath(import.meta.url)), "../../dist/e2e/digits");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** The pages of the made-up preview whose numbers the app writes, and where each keeps them. */
const PAGES = [
  ["workspace", "main time, [data-cv-version]"],
  ["applications", "main .tabular-nums"],
  ["applications/saltmarsh", "main dd .tabular-nums"],
] as const;

async function preview(page: Page, route: string): Promise<void> {
  await page.evaluate((next) => {
    location.hash = `#preview/${next}`;
  }, route);
  await shown(page.locator("main h1").first());
}

/** The text of each of `part`'s elements that holds a digit of either form. */
async function numbers(page: Page, part: string): Promise<string[]> {
  const texts = await page.locator(part).allInnerTexts();
  return texts.filter((text) => /[0-9٠-٩]/.test(text));
}

for (const appearance of ["light", "dark"] as const)
  void test(
    `in Arabic, the digits a person picks are on every page and stay (${appearance})`,
    LIMIT,
    async () => {
      const say = messagesOf("ar");
      const folder = freshFolder(`digits-${appearance}`);
      const app = await startApp(folder, { language: "ar", appearance });
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 900 });
        await openSettings(page, "general");
        const row = page.getByRole("radiogroup", { name: say("settings.digits.label") });
        await shown(row.getByRole("radio", { name: "0123", checked: true }));
        await row.getByRole("radio", { name: "٠١٢٣" }).click();
        await shown(row.getByRole("radio", { name: "٠١٢٣", checked: true }));
        await attachmentShot(page, join(shots, `${appearance}-settings.png`));
        for (const [route, part] of PAGES) {
          await preview(page, route);
          const found = await numbers(page, part);
          assert.ok(found.length > 0, `${route} shows no number`);
          for (const text of found) assert.doesNotMatch(text, /[0-9]/, route);
          await attachmentShot(page, join(shots, `${appearance}-${route.replace("/", "-")}.png`));
        }
      } finally {
        await app.close();
      }
      const again = await startApp(folder);
      try {
        await openSettings(again.page, "general");
        await shown(again.page.getByRole("radio", { name: "٠١٢٣", checked: true }));
        await again.page.getByRole("radio", { name: "English" }).click();
        await shown(again.page.locator("html[lang=en]"));
        assert.equal(await again.page.getByRole("radio", { name: "٠١٢٣" }).count(), 0);
      } finally {
        await again.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
