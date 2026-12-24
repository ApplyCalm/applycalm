// The control that says whether the agent asks before each step (T3_FEATURES §4): the default in
// Settings, and the choice of one application in its message box. Pictures in dist/e2e/step-mode.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  assertNoErrorsLogged,
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { labelOf, modeList, pickMode, stepPicker } from "./step-mode.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const PICTURES = fileURLToPath(new URL("../../dist/e2e/step-mode", import.meta.url));
mkdirSync(PICTURES, { recursive: true });
const NARROW = { width: 960, height: 640 };
const WIDE = { width: 1280, height: 800 };

const savedSettings = (userData: string): unknown =>
  JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"));

/** Fails unless the open list lies whole inside the agent pane, as the browser covers the rest. */
async function assertInPane(page: Page) {
  const [pane, list] = [
    await page.locator('[data-part="feed"]').boundingBox(),
    await modeList(page).boundingBox(),
  ];
  assert.ok(pane && list);
  assert.ok(list.x >= pane.x && list.x + list.width <= pane.x + pane.width, "under the browser");
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, a default is picked in Settings and another for one application`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`step-mode-${language}`);
      const turns = [{ calls: firstTurnCalls(FORM) }];
      writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
      const app = await startApp(userData, { language, appearance });
      const { page } = app;
      const shot = (name: string) =>
        attachmentShot(page, join(PICTURES, `${name}-${language}-${appearance}.png`));
      try {
        await openSettings(page, "general");
        await shown(stepPicker(page));
        assert.equal(await stepPicker(page).getAttribute("aria-label"), labelOf(say, "fill"));
        await stepPicker(page).click();
        await shown(modeList(page));
        await shot("setting");
        await page.keyboard.press("Escape");
        await pickMode(page, say, "ask");
        assert.deepEqual(savedSettings(userData), { language, appearance, stepMode: "ask" });

        await page.evaluate(() => {
          location.hash = "#workspace/new";
        });
        await send(page, say, LINK);
        await siteCard(page, say, FORM);
        // An application with no pick of its own goes by Settings.
        assert.equal(await stepPicker(page).getAttribute("aria-label"), labelOf(say, "ask"));
        for (const [size, name] of [
          [NARROW, "picker-narrow"],
          [WIDE, "picker"],
        ] as const) {
          await setPageSize(page, size);
          await stepPicker(page).click();
          await shown(modeList(page));
          await assertInPane(page);
          await shot(name);
          await page.keyboard.press("Escape");
        }
        await pickMode(page, say, "fill");
        assert.deepEqual(savedSettings(userData), { language, appearance, stepMode: "ask" });
      } finally {
        await app.close();
      }
      assertNoErrorsLogged(userData);
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
