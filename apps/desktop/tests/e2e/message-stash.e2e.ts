// Messages put aside in an application and taken back (docs/T3_FEATURES.md §3), through the real
// app with the scripted stand-in for the agent, in English and in Arabic: by keys alone and by the
// menu, across a restart, and with a list the app cannot write. What is put aside never reaches
// the agent. It keeps pictures in apps/desktop/dist/e2e/message-stash.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts message-stash
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxReads, openNew, openRow } from "./draft-steps.ts";
import { firstTurnCalls, send, shownId, siteCard, toldData } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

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

const PUT = "ControlOrMeta+s";
const gone = { state: "detached", timeout: STEP_MS } as const;
const box = (page: Page) => page.locator("#composer");
const menu = (page: Page) => page.locator("[data-part=stash-menu]");
const rows = (page: Page) => menu(page).locator("[data-part=take-back] bdi");
/** The number on the bookmark, which none has while nothing is put aside. */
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
const inBox = (page: Page) => box(page).evaluate((field) => field === document.activeElement);

/** Writes `text` and puts it aside by the keys. */
async function putAside(page: Page, text: string): Promise<void> {
  await box(page).fill(text);
  await box(page).press(PUT);
  await boxReads(page, "");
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
          await shown(menu(page).getByText(say("composer.stash.empty")), { timeout: STEP_MS });
          await page.screenshot({ path: join(shots, `${at}-empty.png`) });
          await page.keyboard.press("Escape");
          await shown(menu(page), gone);
          assert.equal(await inBox(page), true);
          await putAside(page, first);
          await counted(page, total(1));
          assert.equal(await inBox(page), true);
          await page.screenshot({ path: join(shots, `${at}-put.png`) });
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
      `in ${at}, the menu takes back one of several, deletes one and puts one aside, by keys alone`,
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
          await box(page).press(PUT);
          await shown(rows(page).getByText(third, { exact: true }), { timeout: STEP_MS });
          const [newest = "", cut = "", oldest = ""] = await rows(page).allInnerTexts();
          assert.deepEqual([newest, oldest], [third, first]);
          assert.ok(cut.endsWith("…") && long.startsWith(cut.slice(0, -1)));
          await page.screenshot({ path: join(shots, `${at}-menu.png`) });
          // The first row has the keys. Its bin is next, and then the second row and its bin.
          for (const key of ["Tab", "Tab", "Tab", "Enter"]) await page.keyboard.press(key);
          await counted(page, total(2));
          // The menu has the keys once the pressed bin is gone, so another Enter deletes nothing.
          await menuHasKeys(page);
          for (const key of ["Enter", "Tab", "Tab", "Tab", "Enter"]) await page.keyboard.press(key);
          await boxReads(page, first);
          await shown(menu(page), gone);
          assert.equal(await inBox(page), true);
          await counted(page, total(1));
          // The button puts aside what the box holds, and the keys go back to the box.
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
  "a message the app could not keep stays in the box, and the menu says so",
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
      await page.screenshot({ path: join(shots, "en-light-failed.png") });
      await page.keyboard.press("Escape");
      await boxReads(page, first);
      rmSync(inTheWay, { recursive: true });
      await box(page).press(PUT);
      await boxReads(page, "");
      await counted(page, "1");
    } finally {
      await close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
