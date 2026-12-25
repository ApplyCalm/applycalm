// The person's own list of models in the agent menu (docs/T3_FEATURES.md §2: hide and reorder
// models): made in Settings with the keyboard, then read in the menu of an application, on stand-in
// tools that call no AI. Settings' list is drawn in English and Arabic, light and dark, into
// apps/desktop/dist/e2e/menu-models.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts menu-models
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  providerRootOf,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/menu-models");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

function connected(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "grok");
  writeFileSync(join(bin, "models"), "  * grok-one (default)\n  - grok-two\n  - grok-three\n");
  return folder;
}

const row = (page: Page) => page.locator("[data-part=menu-models]");
const names = (page: Page) => row(page).locator("li label").allInnerTexts();
const menuEntries = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.getSettings()).settings.menuModels);

async function openList(page: Page, say: Say): Promise<void> {
  await row(page)
    .getByRole("button", { name: say("settings.menuModels.choose") })
    .click();
  await shown(row(page).locator("li").first());
}

/** Presses what `names` name at once, before the first change can be saved. */
const pressAtOnce = (page: Page, role: "checkbox" | "button", wanted: readonly string[]) =>
  row(page).evaluate(
    (part, { of, all: asked }) => {
      const found = [
        ...part.querySelectorAll<HTMLElement>(of === "button" ? "button" : `[role=${of}]`),
      ];
      for (const name of asked)
        found
          .find(
            (one) =>
              (one.getAttribute("aria-label") ??
                one.closest("li")?.querySelector("label")?.textContent) === name,
          )
          ?.click();
    },
    { of: role, all: wanted },
  );

/** Holds that the menu always lists `model`: its box is ticked and locked, and `word` says why. */
async function locked(page: Page, model: string, word: string): Promise<void> {
  const line = row(page).locator("li").filter({ hasText: model });
  await shown(line.getByText(word, { exact: true }));
  await shown(line.locator("[role=checkbox][aria-checked=true][data-disabled]"));
}

/** The models the agent menu lists for Grok Build, by the names it gives them, after `then` in it. */
async function inMenu(page: Page, then?: (popup: Locator) => Promise<void>): Promise<string[]> {
  await page.locator("[data-part=agent-picker]").click();
  const popup = page.locator("[data-part=agent-popup]");
  await popup.getByRole("button", { name: "Grok Build", exact: true }).click();
  await shown(popup.getByRole("option").first());
  await then?.(popup);
  const listed = await popup.getByRole("option").allInnerTexts();
  await page.keyboard.press("Escape");
  await shown(popup, { state: "hidden" });
  return listed.map((text) => text.trim());
}

for (const language of ["en", "ar"] as const)
  void test(`the agent menu lists what Settings says, in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const app = await startApp(connected(`menu-models-${language}`), {
      language,
      appearance: "light",
      cliModel: "grok/grok-one",
    });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 900 });
      await page.goto("applycalm://app/index.html#settings/grok");
      await openList(page, say);
      const [first = "", second = "", third = ""] = await names(page);
      assert.ok(first && second && third);
      // The arrow keeps the focus as its row moves, so a second press moves it again.
      const down = row(page).getByRole("button", {
        name: say("settings.menuModels.down", { model: first }),
      });
      await down.focus();
      await page.keyboard.press("Enter");
      await shown(row(page).locator("li").nth(1).filter({ hasText: first }));
      await shown(down.and(page.locator(":focus")));
      const place = say("settings.menuModels.moved", { model: first, place: "2", all: "3" });
      await shownWhen(
        page,
        ({ words }) =>
          [...document.querySelectorAll("[role=status]")].some((one) => one.textContent === words),
        { words: place },
      );
      assert.deepEqual(await names(page), [second, first, third]);
      await row(page).getByRole("checkbox", { name: third }).click();
      await shown(row(page).getByText(say("settings.menuModels.hidden", { number: "1" })));
      await page.goto("applycalm://app/index.html#workspace");
      await send(page, say, "https://sample.example/jobs/7");
      const star = (popup: Locator) =>
        popup.getByRole("button", { name: say("composer.favorite", { model: second }) }).click();
      assert.deepEqual(await inMenu(page, star), [second, first]);
      await page.goto("applycalm://app/index.html#settings/grok");
      await openList(page, say);
      await locked(page, first, say("settings.menuModels.default"));
      await locked(page, second, say("settings.menuModels.favorite"));
      // The page also names the tool's folder, which is this computer's own. Drawn whole, the row
      // needs a window taller than the page above it.
      await setPageSize(page, { width: 1280, height: 1300 });
      await row(page).screenshot({ path: join(shots, `${language}-grok.png`) });
      // Everything comes back in the tool's own order, and the settings are as they were.
      await row(page)
        .getByRole("button", { name: say("settings.menuModels.reset") })
        .click();
      await shown(row(page).locator("li").first().filter({ hasText: first }));
      assert.deepEqual(await names(page), [first, second, third]);
      assert.equal(await menuEntries(page), undefined);
    } finally {
      await app.close();
    }
  });

void test(
  "changes made at once all stay, and the last model a tool lists stays",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = connected("menu-models-at-once");
    const options = { language: "en", appearance: "light" } as const;
    let app = await startApp(folder, options);
    try {
      let { page } = app;
      await page.goto("applycalm://app/index.html#settings/grok");
      await openList(page, say);
      const [first = "", second = "", third = ""] = await names(page);
      const down = say("settings.menuModels.down", { model: first });
      await row(page).getByRole("button", { name: down }).focus();
      await pressAtOnce(page, "button", [down, down]);
      await shown(row(page).locator("li").nth(2).filter({ hasText: first }));
      assert.deepEqual(await names(page), [second, third, first]);
      await shown(row(page).getByRole("button", { name: down }).and(page.locator(":focus")));
      await pressAtOnce(page, "checkbox", [second, first]);
      await shown(row(page).getByText(say("settings.menuModels.hidden", { number: "2" })));
      // The last model in the menu cannot leave it, and says so on hover.
      const kept = row(page).getByTitle(say("settings.menuModels.lastWhy"));
      await shown(kept.filter({ hasText: third }).locator("[role=checkbox][data-disabled]"));
      await app.close();
      // The tool then lists one model alone, which the person hid beside others.
      writeFileSync(join(providerRootOf(folder), "bin", "models"), "  * grok-two (default)\n");
      // It opens on the settings it saved, which name the two hidden models.
      app = await startApp(folder);
      ({ page } = app);
      await page.goto("applycalm://app/index.html#workspace");
      await send(page, say, "https://sample.example/jobs/7");
      // The last known list, which leaves that model out, shows until the tool has answered.
      const answered = (popup: Locator) =>
        shown(popup.getByRole("option").filter({ hasText: second }));
      assert.deepEqual(await inMenu(page, answered), [second]);
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(`Codex's list is drawn (${language}, ${appearance})`, LIMIT, async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`menu-models-${language}-${appearance}`), {
        language,
        appearance,
      });
      const { page } = app;
      try {
        for (const size of [
          { width: 1280, height: 900 },
          { width: 960, height: 640 },
        ]) {
          await setPageSize(page, size);
          await openScreen(page, "settings/codex");
          await openList(page, say);
          // New applications start with Codex's own model while Settings names none.
          await locked(page, "GPT-6.2-Sol", say("settings.menuModels.default"));
          const other = row(page).getByRole("checkbox").last();
          if ((await other.getAttribute("aria-checked")) === "true") await other.click();
          await shown(row(page).getByText(say("settings.menuModels.hidden", { number: "1" })));
          await attachmentShot(
            page,
            join(shots, `${language}-${appearance}-codex-${String(size.width)}.png`),
          );
        }
      } finally {
        await app.close();
      }
    });
