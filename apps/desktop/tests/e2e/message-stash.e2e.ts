// Drafts of an application, put aside and taken back (docs/T3_FEATURES.md §3), through the real
// app with the scripted stand-in for the agent, in English and in Arabic: by keys alone and by the
// menu, with a deleted one put back, across a restart, in the narrowest pane, and with a list the
// app cannot write. What is put aside never reaches the agent. It keeps pictures in apps/desktop/dist/e2e/message-stash.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts message-stash
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxReads, openNew, openRow } from "./draft-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { agentEdge, drag, middle, out } from "./frame-steps.ts";
import { firstTurnCalls, send, shownId, siteCard, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/message-stash");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const WORDS = {
  en: {
    first: "Lead with the map work.",
    long: "Keep the cover letter short, name the two cities where couriers use the map renderer, and leave out the support job.",
    third: "I can start in March.",
  },
  ar: {
    first: "ابدأ بعمل الخرائط.",
    long: "اجعل خطاب التقديم قصيرًا، واذكر المدينتين اللتين يستخدم فيهما السعاة محرك الخرائط، ولا تذكر وظيفة الدعم.",
    third: "أستطيع البدء في مارس.",
  },
} as const;

// The smallest window (main.ts), whose agent pane is 360 px wide.
const NARROW = { width: 960, height: 640 } as const;
const PUT = "ControlOrMeta+s";
const gone = { state: "detached", timeout: STEP_MS } as const;
const box = (page: Page) => page.locator("#composer");
const menu = (page: Page) => page.locator("[data-part=stash-menu]");
const rows = (page: Page) => menu(page).locator("[data-part=take-back] bdi");
/** The number on the button, which none has while nothing is put aside. */
const counted = (page: Page, total: string) =>
  shown(page.locator("[data-part=stash-count]").getByText(total, { exact: true }), {
    timeout: STEP_MS,
  });
const noneLeft = (page: Page) => shown(page.locator("[data-part=stash-count]"), gone);
const digits = (value: number, language: "en" | "ar") =>
  new Intl.NumberFormat(language).format(value);
const menuHasKeys = (page: Page) =>
  shownWhen(
    page,
    () => document.activeElement?.matches("[data-part=stash-menu]"),
    {},
    { timeout: STEP_MS },
  );
/** The keys as the page names them in this test's system and language. */
const keysFor = (say: Say): string => {
  const mac = process.platform === "darwin";
  return `\u2066${mac ? "⌘S" : `${say("frame.keyCtrl")}+S`}\u2069`;
};
const note = (page: Page, text: string) =>
  shown(page.locator("#composer-note").getByText(text, { exact: true }), { timeout: STEP_MS });
/** The row that has the keys, how its ground differs from the menu's, and where its ring is. */
const rowInHand = (page: Page) =>
  menu(page).evaluate((list) => {
    const drafts = [...list.querySelectorAll("li")];
    const at = drafts.findIndex((row) => row.contains(document.activeElement));
    const row = drafts[at];
    const button = document.activeElement;
    if (row === undefined || button === null) return { at, lit: false, ring: 0 };
    return {
      at,
      lit: getComputedStyle(row).backgroundColor !== getComputedStyle(list).backgroundColor,
      ring: Number.parseFloat(getComputedStyle(button).outlineOffset),
    };
  });
const inBox = (page: Page) => box(page).evaluate((field) => field === document.activeElement);

/** How far the menu's only button stands from the menu's side and from its lower edge. */
const roomOf = (button: Locator) =>
  button.evaluate((part) => {
    const own = part.getBoundingClientRect();
    const around = part.closest("[data-part=stash-menu]")?.getBoundingClientRect();
    if (around === undefined) throw new Error("The button is outside the menu");
    return {
      side: Math.round(own.left - around.left),
      below: Math.round(around.bottom - own.bottom),
    };
  });

/** Writes `text` and puts it aside by the keys. */
async function putAside(page: Page, text: string): Promise<void> {
  await box(page).fill(text);
  await box(page).press(PUT);
  await boxReads(page, "");
}

interface PutBack {
  readonly at: string;
  readonly total: (value: number) => string;
  /** The rows once the deleted one is back. */
  readonly back: readonly string[];
}

/** Puts the row just deleted back by its keys and by its button, and then deletes it for good. */
async function putBackByKeys(page: Page, { at, total, back }: PutBack): Promise<void> {
  // The menu has the keys once the pressed bin is gone, so another Enter deletes nothing.
  await menuHasKeys(page);
  await page.keyboard.press("Enter");
  await page.screenshot({ path: join(shots, `${at}-deleted.png`) });
  await page.keyboard.press("ControlOrMeta+z");
  await counted(page, total(3));
  await shown(menu(page).locator("[data-part=undo-drop]"), gone);
  assert.deepEqual(await rows(page).allInnerTexts(), back);
  // The one put back is the newest now, and Undo is the menu's first control.
  for (const key of ["ArrowDown", "Tab", "Enter"]) await page.keyboard.press(key);
  await counted(page, total(2));
  await menuHasKeys(page);
  for (const key of ["Tab", "Enter"]) await page.keyboard.press(key);
  await counted(page, total(3));
  await menuHasKeys(page);
  for (const key of ["ArrowDown", "Tab", "Enter"]) await page.keyboard.press(key);
  await counted(page, total(2));
  await menuHasKeys(page);
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const { first, long, third } = WORDS[language];
    const say = messagesOf(language);
    const total = (value: number) => digits(value, language);

    void test(
      `in ${at}, a message put aside comes back after a restart, and the agent reads none of it`,
      LIMIT,
      async () => {
        const userData = freshFolder(`message-stash-${at}`);
        const turns = [{ calls: firstTurnCalls(FORM) }];
        writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
        let app = await startApp(userData, { language, appearance });
        let id = "";
        try {
          const { page } = app;
          await send(page, say, LINK);
          await siteCard(page, say, FORM);
          id = shownId(page);
          await box(page).press(PUT);
          await shown(
            menu(page).getByText(say("composer.stash.empty", { shortcut: keysFor(say) })),
            { timeout: STEP_MS },
          );
          await page.screenshot({ path: join(shots, `${at}-empty.png`) });
          await page.keyboard.press("Escape");
          await shown(menu(page), gone);
          assert.equal(await inBox(page), true);
          await putAside(page, first);
          await counted(page, total(1));
          assert.equal(await inBox(page), true);
          await note(page, say("composer.stash.savedOne", { shortcut: keysFor(say) }));
          await page.screenshot({ path: join(shots, `${at}-put.png`) });
          // The line under the box says again who gets the words, some seconds after.
          await note(page, say("composer.toProviderWithPictures"));
          // Another application's box offers none of it.
          await openNew(page, say);
          await shown(page.locator("[data-part=stash]"), gone);
        } finally {
          await app.close();
        }
        app = await startApp(userData, { language, appearance });
        try {
          const { page } = app;
          await openRow(page, id);
          await counted(page, total(1));
          // The only one comes back by the same keys, after nothing else is written.
          await box(page).press(PUT);
          await boxReads(page, first);
          await noneLeft(page);
          await page.keyboard.type("!");
          await boxReads(page, `${first}!`);
          assert.ok(toldData(userData).every((data) => !data.includes(first)));
        } finally {
          await app.close();
        }
      },
    );

    void test(
      `in ${at}, the menu takes back one of several, puts a deleted one back and saves one, by keys alone`,
      LIMIT,
      async () => {
        const userData = freshFolder(`message-stash-menu-${at}`);
        const turns = [{ calls: firstTurnCalls(FORM) }];
        writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
        const { page, close } = await startApp(userData, { language, appearance });
        try {
          await send(page, say, LINK);
          await siteCard(page, say, FORM);
          await putAside(page, first);
          await putAside(page, long);
          await putAside(page, `> ${first}\n\n${third}`);
          await counted(page, total(3));
          await note(page, say("composer.stash.savedMany", { shortcut: keysFor(say) }));
          await box(page).press(PUT);
          await shown(rows(page).getByText(third, { exact: true }), { timeout: STEP_MS });
          const [newest = "", cut = "", oldest = ""] = await rows(page).allInnerTexts();
          assert.deepEqual([newest, oldest], [third, first]);
          assert.ok(cut.endsWith("…") && long.startsWith(cut.slice(0, -1)));
          await page.screenshot({ path: join(shots, `${at}-menu.png`) });
          // The first row has the keys. Up goes around to the last one, and Down comes back.
          for (const [key, place] of [
            ["ArrowUp", 2],
            ["ArrowDown", 0],
            ["ArrowDown", 1],
          ] as const) {
            await page.keyboard.press(key);
            assert.deepEqual(await rowInHand(page), { at: place, lit: true, ring: -2 });
          }
          for (const key of ["Tab", "Enter"]) await page.keyboard.press(key);
          await counted(page, total(2));
          await shown(menu(page).getByText(say("composer.stash.dropped"), { exact: true }));
          await putBackByKeys(page, { at, total, back: [cut, third, first] });
          for (const key of ["ArrowUp", "Enter"]) await page.keyboard.press(key);
          await boxReads(page, first);
          await shown(menu(page), gone);
          assert.equal(await inBox(page), true);
          await counted(page, total(1));
          // The button puts aside what the box holds, and the keys go back to the box. A deleted
          // draft may still be offered, and Enter saves all the same.
          await page.locator("[data-part=stash]").focus();
          await page.keyboard.press("Enter");
          await shown(menu(page).getByRole("button", { name: say("composer.stash.put") }));
          await page.screenshot({ path: join(shots, `${at}-offer.png`) });
          await page.keyboard.press("Enter");
          await boxReads(page, "");
          await shown(menu(page), gone);
          await counted(page, total(2));
          assert.equal(await inBox(page), true);
        } finally {
          await close();
        }
      },
    );
  }

void test(
  "a draft the app could not save stays in the box, and one it could not put back is offered still",
  LIMIT,
  async () => {
    const userData = freshFolder("message-stash-failed");
    const turns = [{ calls: firstTurnCalls(FORM) }];
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
    const say = messagesOf("en");
    const { first } = WORDS.en;
    const { page, close } = await startApp(userData, { language: "en", appearance: "light" });
    try {
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      // A folder where the list's new file goes, so the write fails as a full disk would fail it.
      const own = join(userData, "workspace", "attachments", shownId(page));
      const inTheWay = join(own, "stash.json.part");
      mkdirSync(inTheWay, { recursive: true });
      await box(page).fill(first);
      // The failure rises as the page's error too, and so into the app's log.
      const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
      await box(page).press(PUT);
      await failed;
      await shown(menu(page).getByRole("alert").getByText(say("composer.stash.putFailed")), {
        timeout: STEP_MS,
      });
      const { side, below } = await roomOf(menu(page).getByRole("button"));
      assert.equal(below, side, "the button has as much room below as at its side");
      await page.screenshot({ path: join(shots, "en-light-failed.png") });
      await page.keyboard.press("Escape");
      await boxReads(page, first);
      rmSync(inTheWay, { recursive: true });
      await box(page).press(PUT);
      await boxReads(page, "");
      await counted(page, "1");
      await page.locator("[data-part=stash]").click();
      await menu(page).locator("[data-part=drop-stashed]").click();
      await noneLeft(page);
      // While the last one can come back, the menu doesn't say how a first draft is made.
      assert.equal(await menu(page).locator("[data-part=stash-why]").count(), 0);
      mkdirSync(inTheWay);
      const undo = menu(page).locator("[data-part=undo-drop]");
      const undone = page.waitForEvent("pageerror", { timeout: STEP_MS });
      await undo.click();
      await undone;
      await shown(menu(page).getByRole("alert").getByText(say("composer.stash.undoFailed")), {
        timeout: STEP_MS,
      });
      await page.screenshot({ path: join(shots, "en-light-undo-failed.png") });
      rmSync(inTheWay, { recursive: true });
      await undo.click();
      await shown(rows(page).getByText(first, { exact: true }), { timeout: STEP_MS });
      await counted(page, "1");
    } finally {
      await close();
    }
  },
);

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the button keeps its icon and number, and gets its word where the pane is wide enough`,
    LIMIT,
    async () => {
      const userData = freshFolder(`message-stash-narrow-${language}`);
      const turns = [{ calls: firstTurnCalls(FORM) }];
      writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
      const say = messagesOf(language);
      const app = await startApp(userData, { language, appearance: "light" });
      const { page } = app;
      const word = page.locator("[data-part=stash-word]");
      const wide = () => word.evaluate((part) => part.getBoundingClientRect().width > 1);
      try {
        await setPageSize(page, NARROW);
        await shownWhen(page, () => innerWidth === 960);
        await send(page, say, LINK);
        await siteCard(page, say, FORM);
        await putAside(page, WORDS[language].first);
        await counted(page, digits(1, language));
        assert.equal(await wide(), false);
        await attachmentShot(page, join(shots, `${language}-narrow.png`));
        await setPageSize(page, { width: 1280, height: 800 });
        await shownWhen(page, () => innerWidth === 1280);
        // The pane as it starts has no room for the word beside the two pickers.
        assert.equal(await wide(), false);
        await drag(page, await middle(agentEdge(page)), out(language, 160));
        await shownWhen(
          page,
          () => {
            const part = document.querySelector("[data-part=stash-word]");
            return part !== null && part.getBoundingClientRect().width > 1;
          },
          {},
          { timeout: STEP_MS },
        );
        await attachmentShot(page, join(shots, `${language}-wide.png`));
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
