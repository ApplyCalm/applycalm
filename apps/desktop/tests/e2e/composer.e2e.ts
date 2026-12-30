// The Workspace's message box, built as T3 Code's composer is (docs/T3_FEATURES.md §3): a card
// that grows with its lines, a foot with the agent picker and a round send button, and
// Enter that sends. Reviewed on made-up data and through the real app, in English and Arabic.
// It keeps a picture of each in apps/desktop/dist/e2e/composer for the owner.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts composer
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { drawnPng, pick as pickFiles, png } from "./picture-steps.ts";
import { readBack } from "./thread-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const LINE = "Lead with the map work.";
const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "composer");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const boxOf = (page: Page, say: Say) => page.getByRole("textbox", { name: say("composer.label") });

/** What a designer measures on the message box: its field's height, and its foot's two controls. */
const boxFacts = (page: Page) =>
  page.evaluate(() => {
    const field = document.querySelector("#composer");
    const form = field?.closest("form");
    const picker = form?.querySelector("[data-part=agent-picker]");
    const go = form?.querySelector("button[type=submit]");
    if (
      !(field instanceof HTMLTextAreaElement) ||
      !(form instanceof HTMLElement) ||
      !(picker instanceof HTMLElement) ||
      !(go instanceof HTMLElement)
    )
      throw new Error("The page has no message box with an agent picker");
    const [box, button, pick] = [form, go, picker].map((part) => part.getBoundingClientRect());
    if (box === undefined || button === undefined || pick === undefined)
      throw new Error("A part of the message box has no place");
    const rtl = getComputedStyle(form).direction === "rtl";
    return {
      // The button measured is the one that sends, by its name, and the last control of the foot.
      name: go.getAttribute("aria-label"),
      last: go === [...form.querySelectorAll("button")].at(-1),
      height: field.getBoundingClientRect().height,
      scrolls: field.scrollHeight > field.clientHeight,
      round:
        button.width === button.height &&
        Number.parseFloat(getComputedStyle(go).borderTopLeftRadius) >= button.width / 2,
      // The gap from the button to the box's end edge, and from the box's foot.
      toEnd: Math.round(rtl ? button.left - box.left : box.right - button.right),
      toFoot: Math.round(box.bottom - button.bottom),
      // The Arabic picker starts beside the paperclip, or at the row's start without it.
      pickerGap: Math.round(rtl ? box.right - pick.right : button.left - pick.right),
      pickerInFoot: Math.abs(pick.top + pick.height / 2 - (button.top + button.height / 2)) <= 1,
    };
  });

const lines = (count: number) => Array.from({ length: count }, () => LINE).join("\n");

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the message box grows up to a limit and keeps the picker and Send in place`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`composer-box-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await openScreen(page, "workspace/kestrel/agentWaits");
        await shown(boxOf(page, say));
        const empty = await boxFacts(page);
        assert.deepEqual(
          {
            name: empty.name,
            last: empty.last,
            round: empty.round,
            toEnd: empty.toEnd,
            toFoot: empty.toFoot,
            pickerGap: empty.pickerGap,
            pickerInFoot: empty.pickerInFoot,
            scrolls: empty.scrolls,
          },
          {
            name: say("composer.send"),
            last: true,
            round: true,
            toEnd: 9,
            toFoot: 9,
            pickerGap: language === "ar" ? 9 : 8,
            pickerInFoot: true,
            scrolls: false,
          },
        );
        await boxOf(page, say).fill(lines(5));
        const five = await boxFacts(page);
        assert.ok(five.height > empty.height, `${five.height} is not over ${empty.height}`);
        assert.equal(five.scrolls, false);
        await boxOf(page, say).fill(lines(40));
        const forty = await boxFacts(page);
        assert.ok(forty.height > five.height, `${forty.height} is not over ${five.height}`);
        assert.ok(forty.height <= 208, `${forty.height} is over the limit of 208`);
        assert.equal(forty.scrolls, true);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in ar, Shift and Enter start a new line in the message box, and Enter alone sends it, once",
  LIMIT,
  async () => {
    const userData = freshFolder("composer-enter-ar");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
    const app = await startApp(userData, { language: "ar", appearance: "light" });
    const say = messagesOf("ar");
    try {
      const { page } = app;
      const box = boxOf(page, say);
      await shown(box);
      await box.fill(LINE);
      await box.press("Shift+Enter");
      assert.equal(await box.inputValue(), `${LINE}\n`);
      // Nothing written sends nothing, and the box keeps what it holds.
      await box.fill("  ");
      await box.press("Enter");
      assert.equal(await box.inputValue(), "  ");
      // Send is an outline until there are words to send, then it is filled.
      const send = page.getByRole("button", { name: say("composer.send"), exact: true });
      await shown(send.and(page.locator(":not(.bg-action)")));
      const edge = await send.evaluate((button) => {
        const { borderTopColor, borderTopStyle, borderTopWidth } = getComputedStyle(button);
        return { colour: borderTopColor, style: borderTopStyle, width: borderTopWidth };
      });
      assert.notEqual(edge.colour, "rgba(0, 0, 0, 0)");
      assert.deepEqual([edge.style, edge.width], ["solid", "1px"]);
      await box.fill(LINK);
      await shown(send.and(page.locator(".bg-action")));
      // An Enter that picks an input method's candidate, a held Enter and Alt with Enter send
      // nothing (the council on 10784683).
      for (const key of [{ keyCode: 229 }, { repeat: true }, { altKey: true }]) {
        await box.dispatchEvent("keydown", { key: "Enter", ...key });
        assert.equal(await box.inputValue(), LINK, JSON.stringify(key));
      }
      await box.press("Enter");
      await siteCard(page, say, FORM);
      assert.equal(await boxOf(page, say).inputValue(), "");
      const clip = page.getByRole("button", { name: say("composer.attach"), exact: true });
      await shown(clip);
      const picker = page.locator("[data-part=agent-picker]");
      await shown(picker);
      await shown(page.getByRole("button", { name: say("composer.send"), exact: true }));
      const paperclip = await clip.boundingBox();
      const drafts = await page.locator("[data-part=stash]").boundingBox();
      const mode = await page.locator("[data-part=step-mode]").boundingBox();
      assert.ok(paperclip && drafts && mode);
      const foot = await boxFacts(page);
      assert.equal(foot.toEnd, 9);
      // The drafts stand after the paperclip in both languages, and the mode picker after them.
      const row = [mode, drafts, paperclip];
      const gaps = row.flatMap((part, at) => {
        const next = row[at + 1];
        return next ? [next.x - part.x - part.width] : [];
      });
      assert.deepEqual(gaps.map(Math.round), [8, 8]);
      await page.screenshot({ path: join(shots, "ar-with-paperclip.png") });
      // One message of the person's is in the feed, and it is the link.
      const sent = page.locator('[data-from="person"]');
      assert.equal(await sent.count(), 1);
      assert.equal(await sent.getByText(LINK, { exact: true }).count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, a message the app could not keep comes back to the box, with a line that says so",
  LIMIT,
  async () => {
    const userData = freshFolder("composer-unsent-en");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      const box = boxOf(page, say);
      await shown(box);
      // The link that starts the application is not kept either, and comes back.
      await unsent(page, say, userData, LINK);
      // A start that was not kept leaves no application behind.
      assert.deepEqual(await page.evaluate(() => window.applycalm.listApplications()), []);
      await box.press("Enter");
      await siteCard(page, say, FORM);
      await unsent(page, say, userData, LINE);
      // A picture tried after it leaves the line, which goes only with the next send.
      await pickFiles(page, [png("form.png", await drawnPng(page, "Made-up form"))]);
      await shown(page.getByRole("alert").getByText(say("composer.refused.early")));
      await shown(page.getByRole("alert").getByText(say("composer.notSent")));
      await page.screenshot({ path: join(shots, "en-light-unsent.png") });
      const sent = page.locator('[data-from="person"]');
      assert.equal(await sent.getByText(LINE, { exact: true }).count(), 0);
      // Sent again once the store is free, the message is kept and the line goes.
      await box.press("Enter");
      await shown(sent.getByText(LINE, { exact: true }), { timeout: STEP_MS });
      assert.equal(await box.inputValue(), "");
      assert.equal(await page.getByText(say("composer.notSent")).count(), 0);
    } finally {
      await app.close();
    }
  },
);

/** Reads the application the page shows until no turn of it works. */
async function untilIdle(page: Page): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const idle = async (): Promise<void> => {
    const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
    if (!view.working) return;
    if (Date.now() > deadline) throw new Error("A turn of the application still worked");
    await idle();
  };
  await idle();
}

/**
 * Sends `text` while another connection holds the store's write lock, so the app's own write fails
 * once its wait for the lock runs out, as a full disk would fail it. The words come back to the box
 * with a line that says they were not sent.
 */
async function unsent(page: Page, say: Say, userData: string, text: string): Promise<void> {
  const box = boxOf(page, say);
  // No write of the app's own is under way when the lock is taken, and one that was would be
  // waited for, as the app's own writes wait.
  if (shownId(page) !== "") await untilIdle(page);
  const store = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  store.exec("PRAGMA busy_timeout = 5000");
  store.exec("BEGIN IMMEDIATE");
  try {
    await box.fill(text);
    await box.press("Enter");
    await shown(page.getByRole("alert").getByText(say("composer.notSent")), { timeout: STEP_MS });
  } finally {
    store.exec("ROLLBACK");
    store.close();
  }
  assert.equal(await box.inputValue(), text);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `the message box and Scroll to end pass the design review in ${language}, ${appearance}`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`composer-look-${language}-${appearance}`), {
        language,
        appearance,
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        for (const size of SIZES) {
          const name = `${language}-${appearance}-${size.width}`;
          await setPageSize(page, size);
          // An agent at work: Stop takes the send button's place.
          await openScreen(page, "workspace/kestrel/reading");
          await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }));
          await page.screenshot({ path: join(shots, `${name}-working.png`) });
          // An agent that waits: Send, three lines written, and the feed read back from its end.
          await openScreen(page, "workspace/tallbird");
          await shown(page.getByRole("button", { name: say("composer.send") }));
          await boxOf(page, say).fill(lines(3));
          await page.evaluate(readBack, 300);
          await shown(page.getByRole("button", { name: say("feed.toEnd") }));
          await page.screenshot({ path: join(shots, `${name}-read-back.png`) });
        }
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a drawn run at work has Stop, and one that ended Send`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`drawn-runs-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        const send = page.getByRole("button", { name: say("composer.send") });
        for (const state of ["reading", "messages", "agent", "reasoning", "longModel"]) {
          await openScreen(page, `workspace/kestrel/${state}`);
          await shown(stop);
          assert.equal(await send.count(), 0, state);
        }
        for (const state of ["agentWaits", "stopped"]) {
          await openScreen(page, `workspace/kestrel/${state}`);
          await shown(send);
          assert.equal(await stop.count(), 0, state);
        }
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
