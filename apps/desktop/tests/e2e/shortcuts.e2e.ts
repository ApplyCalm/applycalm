// T3 Code's New thread button and keys, and its model picker's keys, as ApplyCalm has them
// (docs/t3 sidebar-navigation.md rows 38 and 303, composer.md rows 80 and 81): the sidebar's New
// application button, mod+N and mod+Shift+O, and mod+Shift+M and mod+Shift+E on the agent picker,
// on made-up data in English and Arabic. It keeps a picture of the sidebar in
// apps/desktop/dist/e2e/shortcuts for the owner.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts shortcuts
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { freshFolder, LIMIT, openScreen, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "shortcuts");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const MAC = process.platform === "darwin";
const MOD = MAC ? "Meta" : "Control";

/** A chord's label as the app writes it, isolated left to right. */
function label(say: Say, shift: boolean, letter: string): string {
  const keys = MAC
    ? `${shift ? "⇧" : ""}⌘${letter}`
    : [say("frame.keyCtrl"), ...(shift ? [say("frame.keyShift")] : []), letter].join("+");
  return `⁦${keys}⁩`;
}

const hashOf = (page: Page) => page.evaluate(() => location.hash);
const atHash = (page: Page, hash: string) =>
  shownWhen(page, ({ want }) => location.hash === want, { want: hash });

/** The sidebar's button, its hover words and its place beside the list's heading. */
async function newButton(page: Page, say: Say, name: string): Promise<void> {
  await openScreen(page, "applications");
  const working = page.getByRole("navigation", { name: say("frame.workingOn") });
  const button = working.getByRole("button", { name: say("start.newApplication"), exact: true });
  await shown(button);
  const hint = say("frame.withShortcut", {
    name: say("start.newApplication"),
    shortcut: label(say, false, "N"),
  });
  assert.equal(await button.getAttribute("title"), hint);
  // The list keeps its heading's name: the button stands beside the heading, not in it.
  const heading = await working.evaluate(
    (nav) => document.getElementById(nav.getAttribute("aria-labelledby") ?? "")?.textContent,
  );
  assert.equal(heading?.includes(say("start.newApplication")), false);
  await page.screenshot({ path: join(shots, `${name}-sidebar.png`) });
  await button.click();
  await atHash(page, "#preview/workspace/new");
}

/** mod+N and mod+Shift+O open a new application from any page, and wait while a popup is open. */
async function newKeys(page: Page, say: Say): Promise<void> {
  await openScreen(page, "profile");
  await page.keyboard.press("ControlOrMeta+n");
  await atHash(page, "#preview/workspace/new");
  await openScreen(page, "settings");
  await page.keyboard.press("ControlOrMeta+Shift+o");
  await atHash(page, "#preview/workspace/new");
  await openScreen(page, "settings/codex/accounts");
  await page.getByRole("button", { name: say("settings.providers.addAccount") }).click();
  const dialog = page.getByRole("dialog");
  await shown(dialog);
  await page.keyboard.press("ControlOrMeta+n");
  await drawn(page);
  await shown(dialog);
  assert.equal(await hashOf(page), "#preview/settings/codex/accounts");
  await openScreen(page, "answers");
  await page.locator("[data-part=person]").click();
  await shown(page.getByRole("menu"));
  await page.keyboard.press("ControlOrMeta+n");
  await drawn(page);
  await shown(page.getByRole("menu"));
  assert.equal(await hashOf(page), "#preview/answers");
}

for (const language of ["en", "ar"] as const satisfies readonly Language[])
  void test(
    `in ${language}, the sidebar's button, mod+N and mod+Shift+O open a new application`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`shortcuts-new-${language}`), {
        language,
        appearance: "light",
      });
      try {
        await newButton(app.page, say, `${language}-light`);
        await newKeys(app.page, say);
      } finally {
        await app.close();
      }
    },
  );

const pickerOf = (page: Page) => page.locator("[data-part=agent-picker]");
const efforts = (page: Page) => page.locator("[role=menu] [data-part=agent-efforts]");

/** Whether the focus is on the reasoning level the agent has picked. */
const onPickedLevel = (page: Page) =>
  shownWhen(
    page,
    () =>
      document.activeElement?.matches(
        "[role=menu] [data-part=agent-efforts] [role=menuitemradio][aria-checked=true]",
      ) === true,
  );

/** mod+Shift+M opens and closes the picker, and a key held down does not flap it. */
async function toggleKeys(page: Page): Promise<void> {
  const menu = page.getByRole("menu");
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await shown(menu);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await shown(menu, { state: "hidden" });
  await page.keyboard.down(MOD);
  await page.keyboard.down("Shift");
  await page.keyboard.down("m");
  await shown(menu);
  // One repeat, as two flaps would leave the menu open again.
  await page.keyboard.down("m");
  await drawn(page);
  await shown(menu);
  await page.keyboard.up("m");
  await page.keyboard.up("Shift");
  await page.keyboard.up(MOD);
  await page.keyboard.press("Escape");
  await shown(menu, { state: "hidden" });
}

/**
 * mod+Shift+E opens the picker on the picked level, and moves there in a picker already open. Each
 * wait comes once Enter has picked the item the keys reached, so the highlight is on a chosen item.
 */
async function effortKeys(page: Page, say: Say): Promise<void> {
  const menu = page.getByRole("menu");
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await shown(efforts(page));
  await onPickedLevel(page);
  // Down from the picked level reaches the next level, High's, and not the accounts.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(say("settings.providers.effort.xhigh")));
  // Home reaches the first account. The chord then brings the focus back to the level.
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(say("composer.ownCodex")));
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await onPickedLevel(page);
  await shown(menu);
  await shown(
    efforts(page).getByRole("menuitemradio", {
      name: say("settings.providers.effort.xhigh"),
      checked: true,
    }),
  );
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await shown(menu, { state: "hidden" });
}

/** Another menu keeps the keys: the picker's chords wait until it closes. */
async function anotherMenu(page: Page): Promise<void> {
  await page.locator("[data-part=person]").click();
  await shown(page.getByRole("menu"));
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await drawn(page);
  assert.equal(await efforts(page).count(), 0);
  await page.keyboard.press("Escape");
  await shown(page.getByRole("menu"), { state: "hidden" });
}

for (const language of ["en", "ar"] as const satisfies readonly Language[])
  void test(
    `in ${language}, mod+Shift+M opens and closes the agent picker, and mod+Shift+E opens its levels`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`shortcuts-picker-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        await openScreen(page, "workspace/kestrel/agent");
        const hint = say("frame.withShortcut", {
          name: say("composer.agent"),
          shortcut: label(say, true, "M"),
        });
        assert.equal(await pickerOf(page).getAttribute("title"), hint);
        await toggleKeys(page);
        await effortKeys(page, say);
        await anotherMenu(page);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
