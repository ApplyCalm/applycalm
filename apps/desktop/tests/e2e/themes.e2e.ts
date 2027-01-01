// Settings' Colours (docs/T3_FEATURES.md §11, more themes) in the real app on made-up data: each
// set of colours is chosen as a person does, stays after a restart of the page, and leaves a site's
// page and a CV's sheet as they were. The screens are drawn in each set, in light
// English and dark Arabic, into apps/desktop/dist/e2e/themes.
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
const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;
const DRAWN = ["workspace", "applications", "cv", "settings/general"] as const;

/** The ground and the main button's colour as `part` of the page has them. */
const colours = (page: Page, part: string) =>
  page
    .locator(part)
    .first()
    .evaluate((found) => {
      const style = getComputedStyle(found);
      return ["--surface", "--action"].map((name) => style.getPropertyValue(name));
    });
/** The site on the Workspace and the sheet on the CVs page, which no set of colours changes. */
const KEPT = { workspace: "[data-site]", cv: "[data-sheet]" } as const;
type Kept = Readonly<Partial<Record<(typeof DRAWN)[number], readonly string[] | undefined>>>;
const keptOn = async (page: Page, screen: string) =>
  screen === "workspace" || screen === "cv" ? colours(page, KEPT[screen]) : undefined;

for (const [language, appearance] of LOOKS)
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
        const [ground, action] = await colours(page, ":root");
        const site = await keptOn(page, "workspace");
        await openScreen(page, "cv");
        const kept: Kept = { workspace: site, cv: await keptOn(page, "cv") };
        for (const own of Object.values(kept))
          assert.match(String(own), /^#[0-9a-f]{6},#[0-9a-f]{6}$/);
        const seen = new Set([action]);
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
            assert.deepEqual(await keptOn(page, screen), kept[screen], `${theme} on ${screen}`);
            const name = `${language}-${appearance}-${theme}-${screen.replace("/", "-")}.png`;
            await attachmentShot(page, join(shots, name));
          }
          await openScreen(page, "workspace");
          const [groundNow, actionNow] = await colours(page, ":root");
          seen.add(actionNow);
          // Dark keeps its neutral grounds in every set.
          assert.equal(groundNow === ground, appearance === "dark");
        }
        assert.equal(seen.size, 1 + THEMES.length);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
