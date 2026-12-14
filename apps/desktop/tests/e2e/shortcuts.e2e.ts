// T3 Code's New thread button and keys, and its model picker's keys, as ApplyCalm has them
// (docs/t3 sidebar-navigation.md rows 38, 303, 340 and 350): the sidebar's New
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
import { MODELS_LATER } from "../../src/renderer/preview/data/picker.ts";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import type { Language } from "../../src/shared/settings.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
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
  const named = page.getByRole("navigation", { name: say("start.newApplication") });
  assert.equal(await named.count(), 0);
  await page.screenshot({ path: join(shots, `${name}-sidebar.png`) });
  await button.click();
  await atHash(page, "#preview/workspace/new");
}

/**
 * A held mod+N, or one an input method takes, leaves the page where it is. The same key without
 * either opens a new application, so the page hears the keys sent here.
 */
async function heldOrComposed(page: Page): Promise<void> {
  await openScreen(page, "profile");
  const send = (repeat: boolean, isComposing: boolean) => {
    const init = { key: "n", code: "KeyN", metaKey: MAC, ctrlKey: !MAC, repeat, isComposing };
    return page.evaluate((keys) => dispatchEvent(new KeyboardEvent("keydown", keys)), init);
  };
  await send(true, false);
  await send(false, true);
  await drawn(page);
  assert.equal(await hashOf(page), "#preview/profile");
  await send(false, false);
  await atHash(page, "#preview/workspace/new");
}

/** In a narrow window the button shuts the sidebar it sits in, even over the new application. */
async function inOverlay(page: Page, say: Say): Promise<void> {
  await setPageSize(page, { width: 960, height: 640 });
  await openScreen(page, "workspace/new");
  await page.getByRole("button", { name: say("frame.showSidebar") }).click();
  const overlay = page.locator("[data-overlay]");
  await shown(overlay);
  await overlay.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
  await shown(overlay, { state: "hidden" });
  assert.equal(await hashOf(page), "#preview/workspace/new");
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
  const picker = page.locator("[data-part=picker]");
  await shown(picker);
  await page.keyboard.press("ControlOrMeta+n");
  await drawn(page);
  await shown(picker);
  assert.equal(await hashOf(page), "#preview/answers");
  await page.keyboard.press("Escape");
  await shown(picker, { state: "hidden" });
}

/**
 * Where scrollbars take room, as on Windows or on a Mac set to show them, the list hides its own as
 * T3 Code's sidebar does, so the button's end edge stays on the line the rows' end edges share.
 */
async function besideScrollbar(page: Page, say: Say, name: string): Promise<void> {
  await setPageSize(page, { width: 1280, height: 480 });
  await openScreen(page, "applications");
  await page.evaluate(() =>
    document.styleSheets[0]?.insertRule("::-webkit-scrollbar { width: 12px }"),
  );
  await drawn(page);
  const working = page.getByRole("navigation", { name: say("frame.workingOn") });
  await shown(working.getByRole("button", { name: say("start.newApplication"), exact: true }));
  const edges = await working.evaluate((nav) => {
    const rtl = getComputedStyle(nav).direction === "rtl";
    const end = (part: Element | null) => {
      const box = part?.getBoundingClientRect();
      return box === undefined ? null : Math.round(rtl ? box.left : box.right);
    };
    const list = nav.querySelector("ul");
    return {
      scrolls: list !== null && list.scrollHeight > list.clientHeight,
      button: end(nav.querySelector("button")),
      row: end(nav.querySelector("a")),
    };
  });
  assert.ok(edges.scrolls, "the list is longer than the window");
  assert.equal(edges.button, edges.row);
  await page.screenshot({ path: join(shots, `${name}-scrollbar.png`) });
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
        await heldOrComposed(app.page);
        await newKeys(app.page, say);
        await besideScrollbar(app.page, say, `${language}-light`);
        await inOverlay(app.page, say);
      } finally {
        await app.close();
      }
    },
  );

const pickerOf = (page: Page) => page.locator("[data-part=agent-picker]");
const popupOf = (page: Page) => page.locator("[data-part=agent-popup]");
const efforts = (page: Page) => page.locator("[data-part=agent-popup] [data-part=agent-efforts]");

/** Whether the focus is on the reasoning level the agent has picked. */
const onPickedLevel = (page: Page) =>
  shownWhen(
    page,
    () =>
      document.activeElement?.matches(
        "[data-part=agent-popup] [data-part=agent-efforts] [role=radio][aria-checked=true]",
      ) === true,
  );

/** mod+Shift+M opens and closes the picker, and a key held down does not flap it. */
async function toggleKeys(page: Page): Promise<void> {
  const menu = popupOf(page);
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
  const menu = popupOf(page);
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await shown(efforts(page));
  await onPickedLevel(page);
  // Down from the picked level reaches the next level, High's, and not the accounts.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(say("settings.providers.effort.xhigh")));
  // Shift and Tab go back to the search, where Enter picks the account its words find. The chord
  // then brings the focus back to the level.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type(say("composer.ownCodex"));
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(say("composer.ownCodex")));
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await onPickedLevel(page);
  await shown(menu);
  await shown(
    efforts(page).getByRole("radio", {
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
  const person = page.locator("[data-part=picker]");
  await shown(person);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await drawn(page);
  assert.equal(await pickerOf(page).getAttribute("aria-expanded"), "false");
  assert.equal(await page.locator("[data-part=agent-popup], [data-part=picker]").count(), 1);
  await shown(person);
  await page.keyboard.press("Escape");
  await shown(person, { state: "hidden" });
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

/** Kestrel's turn on a Codex that reads the Work account's models when the test answers. */
const LATER = "workspace/kestrel/agentLater";
const answerModels = (page: Page, detail: "models" | "failed") =>
  page.evaluate((values) => dispatchEvent(new CustomEvent(values.event, values)), {
    event: MODELS_LATER,
    detail,
  });

/** Waits until the open menu has finished opening, as the picker's onOpenChangeComplete does. */
async function settled(page: Page): Promise<void> {
  await shownWhen(page, () => {
    const menu = document.querySelector("[data-part=agent-popup]");
    return (
      menu !== null &&
      !menu.hasAttribute("data-starting-style") &&
      menu.getAnimations({ subtree: true }).length === 0
    );
  });
  await drawn(page);
}

/**
 * Marks the page when the focus enters the levels from now on. A pointer that leaves an item
 * gives the focus back to the menu, so the focus at the end would not show where it went.
 */
const watchLevels = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    root.dataset["levels"] = "unfocused";
    document.addEventListener("focusin", (event) => {
      if (event.target instanceof Element && event.target.closest("[data-part=agent-efforts]"))
        root.dataset["levels"] = "focused";
    });
  });
const levelsFocused = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset["levels"] === "focused");

/** mod+Shift+E waits for the levels through a read that failed before and is read again. */
async function afterFailedRead(page: Page, say: Say): Promise<void> {
  const menu = popupOf(page);
  await openScreen(page, LATER);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await shown(menu.getByText(say("composer.checkingModels")));
  await answerModels(page, "failed");
  await shown(menu.getByText(say("composer.modelsFailed")));
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await shown(menu, { state: "hidden" });
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await settled(page);
  await answerModels(page, "models");
  await onPickedLevel(page);
}

/** mod+Shift+M closing the picker drops the wait, so opening it again leaves the focus be. */
async function closedWhileReading(page: Page, say: Say): Promise<void> {
  const menu = popupOf(page);
  await openScreen(page, LATER);
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await shown(menu.getByText(say("composer.checkingModels")));
  await settled(page);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await shown(menu, { state: "hidden" });
  await answerModels(page, "models");
  await watchLevels(page);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await shown(efforts(page));
  await settled(page);
  assert.equal(await levelsFocused(page), false);
}

/** A pick of another account drops the wait, so its levels do not take the focus. */
async function pickedWhileWaiting(page: Page, say: Say): Promise<void> {
  const menu = popupOf(page);
  const [, side] = ACCOUNTS;
  assert.ok(side !== undefined);
  await openScreen(page, LATER);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await answerModels(page, "failed");
  await shown(menu.getByText(say("composer.modelsFailed")));
  await settled(page);
  await page.keyboard.press("ControlOrMeta+Shift+e");
  await drawn(page);
  await watchLevels(page);
  await menu.getByRole("option", { name: side.name, exact: true }).click();
  await shown(efforts(page).getByRole("radio").first());
  await settled(page);
  assert.equal(await levelsFocused(page), false);
}

const waits = [
  ["through a failed read that is read again", afterFailedRead],
  ["until the picker closes", closedWhileReading],
  ["until another account is picked", pickedWhileWaiting],
] as const;

for (const [when, flow] of waits)
  void test(
    `mod+Shift+E waits for the levels while the models are read, ${when}`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`shortcuts-${flow.name}`), {
        language: "en",
        appearance: "light",
      });
      try {
        await flow(app.page, messagesOf("en"));
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
