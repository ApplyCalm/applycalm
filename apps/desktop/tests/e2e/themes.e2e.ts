// Settings' Colours (docs/T3_FEATURES.md §11, more themes) in the real app on made-up data: each
// set of colours is chosen as a person does, stays after a restart of the page, and leaves a site's
// page and a CV's sheet as they were. The screens are drawn in each set, in English and Arabic,
// light and dark, into apps/desktop/dist/e2e/themes.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts themes
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openScreen,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/themes");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const THEMES = ["slate", "pine", "plum"] as const;
const DRAWN = ["workspace", "applications", "cv", "settings/general"] as const;

/** The colours of the app's page, its main button, and the first site's page or CV sheet on it. */
const colours = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const [app, kept] = [root, root.querySelector("[data-site], [data-paper]")].map((part) => {
      const style = part === null ? undefined : getComputedStyle(part);
      return {
        surface: style?.getPropertyValue("--surface"),
        action: style?.getPropertyValue("--action"),
      };
    });
    return { surface: app?.surface, action: app?.action, kept: `${kept?.surface} ${kept?.action}` };
  });

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `each set of colours is chosen, stays and is drawn (${language}, ${appearance})`,
      LIMIT,
      async () => {
        const say = messagesOf(language);
        const app = await startApp(freshFolder(`themes-${language}-${appearance}`), {
          language,
          appearance,
        });
        try {
          const { page } = app;
          await setPageSize(page, { width: 1280, height: 900 });
          await openScreen(page, "workspace");
          const first = await colours(page);
          assert.match(first.kept, /^#[0-9a-f]{6} #[0-9a-f]{6}$/);
          const seen = new Set([first.action]);
          for (const theme of THEMES) {
            await openSettings(page, "general");
            const group = page.getByRole("radiogroup", { name: say("settings.theme.label") });
            await group.getByRole("radio", { name: say(`settings.theme.${theme}`) }).click();
            await shown(
              group.locator("[aria-checked=true]").getByText(say(`settings.theme.${theme}`)),
            );
            await page.reload();
            for (const screen of DRAWN) {
              await openScreen(page, screen);
              const name = `${language}-${appearance}-${theme}-${screen.replace("/", "-")}.png`;
              await attachmentShot(page, join(shots, name));
            }
            await openScreen(page, "workspace");
            const now = await colours(page);
            seen.add(now.action);
            assert.equal(now.kept, first.kept);
            // Dark keeps its neutral grounds in every set.
            assert.equal(now.surface === first.surface, appearance === "dark");
          }
          assert.equal(seen.size, 1 + THEMES.length);
        } finally {
          await app.close();
        }
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
