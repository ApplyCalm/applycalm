// The words written in the message box and not sent, in the real app (gap review of 2026-12-13,
// finding 24): each application keeps its own, and New application its own, across a switch, as
// T3 Code keeps each thread's draft. A message whose send failed is still in its application's
// box, with the line that says it was not sent, when the person leaves and comes back.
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
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxOf, boxReads, openNew, openRow } from "./draft-steps.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The pictures, kept in apps/desktop/dist/e2e/drafts for the owner.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "drafts");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const OTHER = forms.pageUrl("greenhouse");
// Each turn opens its job and ends.
const OPENS = { calls: firstTurnCalls(LINK).slice(0, 1) };
const WORDS = {
  en: {
    first: "Lead with the map work, please.",
    second: "Keep the cover note short.",
    fresh: "Orchard Lane, courier app developer",
  },
  ar: {
    first: "ابدأ بعمل الخرائط من فضلك.",
    second: "اجعل رسالة التقديم قصيرة.",
    fresh: "أورتشارد لين، مطور تطبيق السعاة",
  },
};

async function appIn(name: string, language: "en" | "ar") {
  const userData = freshFolder(name);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [OPENS] })}\n`);
  return { ...(await startApp(userData, { language, appearance: "light" })), userData };
}

/** Sends `link` from New application, and waits for its application to show it. */
async function started(page: Page, say: Say, link: string): Promise<string> {
  const before = shownId(page);
  await send(page, say, link);
  await shownWhen(
    page,
    ({ was }) =>
      /workspace\/\d+$/.test(location.hash) && !location.hash.endsWith(`/${String(was)}`),
    { was: before },
  );
  await shown(page.locator('[data-from="person"]').getByText(link), { timeout: STEP_MS });
  return shownId(page);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, each application keeps the words written in its box, and New application its own`,
    LIMIT,
    async () => {
      const app = await appIn(`drafts-switch-${language}`, language);
      const say = messagesOf(language);
      const words = WORDS[language];
      try {
        const { page } = app;
        const box = boxOf(page, say);
        const first = await started(page, say, LINK);
        await box.fill(words.first);
        await openNew(page, say);
        await boxReads(page, "");
        const second = await started(page, say, OTHER);
        assert.equal(await box.inputValue(), "");
        await box.fill(words.second);
        await openRow(page, first);
        await boxReads(page, words.first);
        await openRow(page, second);
        await boxReads(page, words.second);
        await openNew(page, say);
        await boxReads(page, "");
        await box.fill(words.fresh);
        await openRow(page, first);
        await boxReads(page, words.first);
        await openNew(page, say);
        await boxReads(page, words.fresh);
      } finally {
        await app.close();
      }
    },
  );
}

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

void test(
  "a message whose send failed is still in its box, with its line, when the person leaves and comes back",
  LIMIT,
  async () => {
    const app = await appIn("drafts-unsent", "en");
    const say = messagesOf("en");
    const { first } = WORDS.en;
    try {
      const { page } = app;
      const box = boxOf(page, say);
      const id = await started(page, say, LINK);
      await untilIdle(page);
      // Another connection holds the store's write lock, so the app's own write of the message
      // fails once its wait for the lock runs out, as a full disk would fail it. The wait holds the
      // main process, and the key press with it, so the send has failed when the press returns.
      const store = new DatabaseSync(join(app.userData, "workspace", DATABASE_FILE));
      store.exec("PRAGMA busy_timeout = 5000");
      store.exec("BEGIN IMMEDIATE");
      try {
        await box.fill(first);
        // The failure rises as the page's error, since nothing on the page can do more with it.
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        await box.press("Enter");
        await failed;
      } finally {
        store.exec("ROLLBACK");
        store.close();
      }
      await shown(page.getByRole("alert").getByText(say("composer.notSent")), { timeout: STEP_MS });
      // New application holds none of it.
      await openNew(page, say);
      await boxReads(page, "");
      assert.equal(await page.getByText(say("composer.notSent")).count(), 0);
      await openRow(page, id);
      await shown(page.getByRole("alert").getByText(say("composer.notSent")), { timeout: STEP_MS });
      await boxReads(page, first);
      await page.screenshot({ path: join(shots, "en-light-unsent-back.png") });
      await box.press("Enter");
      const sent = page.locator('[data-from="person"]');
      await shown(sent.getByText(first, { exact: true }), { timeout: STEP_MS });
      assert.equal(await page.getByText(say("composer.notSent")).count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
