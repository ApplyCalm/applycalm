// Drafts after a step that failed (docs/T3_FEATURES.md §3), through the real app with the scripted
// stand-in for the agent. A deleted draft an undo failed on stays on offer until it is back, a list
// the app could not read is read again as the menu opens, and two fields of one name are told apart.
// It keeps pictures in apps/desktop/dist/e2e/message-stash-again.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts message-stash-again
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { PointedField } from "@applycalm/core/message-fields";
import { type Stash, STASH_MOST } from "@applycalm/core/stashed-message";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxReads, openNew, openRow } from "./draft-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/message-stash-again");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const FORM = forms.pageUrl("greenhouse");
const FIRST = "Lead with the map work.";
const SECOND = "I can start in March.";
const PUT = "ControlOrMeta+s";
const gone = { state: "detached", timeout: STEP_MS } as const;
const box = (page: Page) => page.locator("#composer");
const menu = (page: Page) => page.locator("[data-part=stash-menu]");
const rows = (page: Page) => menu(page).locator("[data-part=take-back] bdi");
const undo = (page: Page) => menu(page).locator("[data-part=undo-drop]");
const openMenu = (page: Page) => page.locator("[data-part=stash]").click();
const counted = (page: Page, total: number) =>
  shown(page.locator("[data-part=stash-count]").getByText(String(total), { exact: true }), {
    timeout: STEP_MS,
  });
const alert = (page: Page, text: string) =>
  shown(menu(page).getByRole("alert").getByText(text, { exact: true }), { timeout: STEP_MS });
const draft = (text: string, at: number, fields: readonly PointedField[] = []): Stash[number] => ({
  id: `0b0c6a52-5b1e-4d0e-9a51-2f0a3f1f${String(at).padStart(4, "0")}`,
  at: new Date(Date.UTC(2026, 11, 1) - at * 60_000).toISOString(),
  text,
  fields,
});

const city = (over: string): PointedField => ({
  question: "City",
  kind: "textbox",
  over,
  nth: 1,
  of: 1,
  page: FORM,
});
/** `text` without the marks that keep its direction. */
const plain = (text: string) => text.replace(/[\u2066-\u2069]/gu, "");

interface Opened {
  readonly page: Page;
  readonly say: Say;
  /** Leaves the application for New application and comes back, which reads the list again. */
  readonly comeBack: () => Promise<void>;
  /** Does `step`, which fails and says so as an error of the page too. */
  readonly failing: (step: () => Promise<unknown>) => Promise<void>;
  readonly file: string;
}

/** Runs `body` in an application that waits at its site card. */
async function inApplication(name: string, body: (opened: Opened) => Promise<void>) {
  const userData = freshFolder(`message-stash-again-${name}`);
  writeFileSync(
    fakeHarnessFile(userData),
    JSON.stringify({ turns: [{ calls: firstTurnCalls(FORM) }] }),
  );
  const say = messagesOf("en");
  const { page, close } = await startApp(userData, { language: "en", appearance: "light" });
  try {
    await send(page, say, forms.pageUrl("employer"));
    await siteCard(page, say, FORM);
    const id = shownId(page);
    const folder = join(userData, "workspace", "attachments", id);
    mkdirSync(folder, { recursive: true });
    await body({
      page,
      say,
      file: join(folder, "stash.json"),
      comeBack: async () => {
        await openNew(page, say);
        await shown(page.locator("[data-part=stash]"), gone);
        await openRow(page, id);
        await shown(page.locator("[data-part=stash]"), { timeout: STEP_MS });
      },
      failing: async (step) => {
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        await step();
        await failed;
      },
    });
  } finally {
    await close();
  }
}

void test(
  "a deleted draft an undo failed on stays on offer, through another application and another save",
  LIMIT,
  () =>
    inApplication("undo", async ({ page, say, file, comeBack, failing }) => {
      await box(page).fill(FIRST);
      await box(page).press(PUT);
      await counted(page, 1);
      await openMenu(page);
      await menu(page).locator("[data-part=drop-stashed]").click();
      await shown(page.locator("[data-part=stash-count]"), gone);
      // A folder where the list's new file goes, so the write fails as a full disk would fail it.
      mkdirSync(`${file}.part`);
      await failing(() => undo(page).click());
      await alert(page, say("composer.stash.undoFailed"));
      rmSync(`${file}.part`, { recursive: true });
      await page.keyboard.press("Escape");
      await shown(menu(page), gone);
      await comeBack();
      await box(page).fill(SECOND);
      await box(page).press(PUT);
      await boxReads(page, "");
      const saved = page.locator("#composer-note").getByText("Draft saved.");
      await shown(saved, { timeout: STEP_MS });
      // The line goes when the five seconds are over, in which a deleted draft is offered.
      await shown(saved, gone);
      await openMenu(page);
      await shown(menu(page).getByText(say("composer.stash.dropped"), { exact: true }));
      await page.screenshot({ path: join(shots, "still-offered.png") });
      await undo(page).click();
      await counted(page, 2);
      assert.deepEqual(await rows(page).allInnerTexts(), [FIRST, SECOND]);
      await shown(undo(page), gone);
    }),
);

void test(
  "an undo into a full list says that it is full, and works once a draft is deleted",
  LIMIT,
  () =>
    inApplication("full", async ({ page, say, file, comeBack, failing }) => {
      const many = Array.from({ length: STASH_MOST }, (_, at) => draft(`Draft ${at}`, at));
      writeFileSync(file, JSON.stringify(many));
      await comeBack();
      await counted(page, STASH_MOST);
      await openMenu(page);
      await menu(page).locator("[data-part=drop-stashed]").first().click();
      await counted(page, STASH_MOST - 1);
      await page.keyboard.press("Escape");
      await box(page).fill(FIRST);
      await box(page).press(PUT);
      await counted(page, STASH_MOST);
      await openMenu(page);
      await failing(() => undo(page).click());
      await alert(page, say("composer.stash.full", { total: String(STASH_MOST) }));
      await page.screenshot({ path: join(shots, "full.png") });
      await menu(page).locator("[data-part=drop-stashed]").last().click();
      await counted(page, STASH_MOST - 1);
      // The first one deleted takes the place, and the one deleted for it waits on.
      await failing(() => undo(page).click());
      await counted(page, STASH_MOST);
      assert.deepEqual((await rows(page).allInnerTexts()).slice(0, 2), ["Draft 0", FIRST]);
      await shown(menu(page).getByText(say("composer.stash.dropped"), { exact: true }));
    }),
);

void test("a list the app could not read is read again each time the menu opens", LIMIT, () =>
  inApplication("read", async ({ page, say, file, comeBack, failing }) => {
    await box(page).fill(FIRST);
    await box(page).press(PUT);
    await counted(page, 1);
    writeFileSync(file, "[");
    await failing(comeBack);
    await failing(() => openMenu(page));
    await alert(page, say("composer.stash.readFailed"));
    await page.keyboard.press("Escape");
    await shown(menu(page), gone);
    writeFileSync(file, JSON.stringify([draft(SECOND, 0)]));
    await openMenu(page);
    await shown(rows(page).getByText(SECOND, { exact: true }), { timeout: STEP_MS });
    assert.equal(await menu(page).getByRole("alert").count(), 0);
  }),
);

void test(
  "two fields of one name show what is over each, on the draft and on their chips",
  LIMIT,
  () =>
    inApplication("fields", async ({ page, say, file, comeBack }) => {
      const fields = [city("Current address"), city("Previous address")];
      writeFileSync(file, JSON.stringify([draft("", 0, fields)]));
      await comeBack();
      await openMenu(page);
      assert.equal(
        plain(await rows(page).innerText()),
        "City · Current address and City · Previous address",
      );
      await page.screenshot({ path: join(shots, "fields-draft.png") });
      await menu(page).locator("[data-part=take-back]").click();
      const chips = page.locator("[data-part=pointed-fields]").getByRole("listitem");
      await shown(chips.filter({ hasText: "Previous address" }), { timeout: STEP_MS });
      const names = await chips
        .getByRole("button")
        .evaluateAll((all) => all.map((button) => button.getAttribute("aria-label") ?? ""));
      assert.deepEqual(
        names.map(plain),
        ["Current address", "Previous address"].map((over) =>
          say("point.remove", { name: `City · ${over}` }),
        ),
      );
      await page.screenshot({ path: join(shots, "fields-chips.png") });
    }),
);

void test("the app never came to the front while the tests ran", neverInFront);
