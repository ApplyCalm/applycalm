// A PDF locked with a password asks for it in the draft and opens in the app's own page, as T3
// Code's preview does (docs/t3/composer.md §8). The password reaches no file and no agent.
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { sendButton, toFit, TURNS, WORDS } from "./composer-picture-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { toldData, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import type { Say } from "./messages.ts";
import { pick } from "./picture-steps.ts";
import { isShut } from "./unseen.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/composer-locked-pdf");
mkdirSync(shots, { recursive: true });
// The password of a made-up fixture (AGENTS.md, rule 8).
const PASSWORD = "orchard lane";
const pdf = (name: string, fixture: string) => ({
  name,
  type: "application/pdf",
  bytes: [
    ...readFileSync(
      join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures", fixture),
    ),
  ],
});
const LOCKED = pdf("certificate.pdf", "locked.pdf");

/** Whether any file below `folder` holds `words`, but for those Windows keeps shut as the app `runs`. */
const holds = (folder: string, words: string, runs: boolean): boolean =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .some((path) => !(runs && isShut(path)) && readFileSync(path).includes(words));

/** Opens the text the unlocked file became, takes its picture to `path` and gives the text. */
async function previewedText(page: Page, say: Say, path: string) {
  const preview = say("composer.previewPicture", { name: LOCKED.name });
  await page.getByRole("button", { name: preview }).click();
  const words = page.getByRole("dialog", { name: LOCKED.name }).locator("[data-part=draft-text]");
  await shown(words);
  const text = (await words.textContent()) ?? "";
  assert.match(text, /\S/u);
  await attachmentShot(page, path);
  await page.keyboard.press("Escape");
  await shown(words, { state: "detached" });
  return text;
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language} and ${appearance}, a locked PDF opens with its password and the agent reads it`,
    LIMIT,
    async () => {
      const label = `${language}-${appearance}`;
      const app = await appWith(`locked-pdf-${label}`, language, TURNS, appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        await page.locator("#composer").fill(WORDS[language]);
        await pick(page, [LOCKED]);
        const opener = page.getByRole("button", {
          name: say("composer.unlockNamed", { name: LOCKED.name }),
        });
        await shown(opener, { timeout: STEP_MS });
        await shown(page.getByText(say("composer.off.locked"), { exact: true }).first());
        assert.equal(await sendButton(page, say).isDisabled(), true);
        await page.locator("#composer").press("Enter");
        assert.equal(await page.locator("#composer").inputValue(), WORDS[language]);
        await attachmentShot(page, join(shots, `${label}-draft.png`));

        await opener.press("Enter");
        const dialog = page.getByRole("dialog", { name: LOCKED.name });
        const field = dialog.getByLabel(say("composer.filePassword"));
        await shown(field);
        assert.equal(await field.getAttribute("type"), "password");
        await attachmentShot(page, join(shots, `${label}-ask.png`));
        await field.fill("orchard");
        await field.press("Enter");
        await shown(dialog.getByText(say("composer.wrongPassword"), { exact: true }));
        assert.equal(await field.inputValue(), "");
        assert.equal(await field.evaluate((input) => input === document.activeElement), true);
        await setPageSize(page, { width: 960, height: 640 });
        await attachmentShot(page, join(shots, `${label}-wrong-small.png`));
        await field.fill(PASSWORD);
        await dialog.getByRole("button", { name: say("composer.unlock"), exact: true }).click();
        await shown(dialog, { state: "detached" });
        const focused = await page.evaluate(() => document.activeElement?.id);
        assert.equal(focused, "composer");

        const text = await previewedText(page, say, join(shots, `${label}-text.png`));
        await sendButton(page, say).click();
        const feed = page.locator("[data-part=feed]");
        const sent = say("feed.previewDocument", { name: LOCKED.name });
        await shown(feed.getByRole("button", { name: sent }), { timeout: STEP_MS });
        await feed.getByRole("button", { name: say("fit.tailor") }).click();
        await untilKind(page, "tailor");
        const told: unknown = JSON.parse(toldData(app.userData).at(-1) ?? "");
        assert.ok(typeof told === "object" && told !== null && "documents" in told);
        assert.deepEqual(told.documents, [{ name: LOCKED.name, text }]);
        assert.equal(holds(app.userData, PASSWORD, true), false);
      } finally {
        await app.close();
      }
      assert.equal(holds(app.userData, PASSWORD, false), false);
    },
  );
}

void test(
  "a PDF that opens without a password joins as usual, and a locked one can be taken out",
  LIMIT,
  async () => {
    const app = await appWith("locked-pdf-open", "en", TURNS);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFit(page, say);
      const workers: string[] = [];
      page.on("worker", (worker) => workers.push(worker.url()));
      const open = pdf("letter.pdf", "owner-locked.pdf");
      await pick(page, [open, LOCKED]);
      const unlock = say("composer.unlockNamed", { name: LOCKED.name });
      await shown(page.getByRole("button", { name: unlock }), { timeout: STEP_MS });
      await shown(
        page.getByRole("button", { name: say("composer.previewPicture", { name: open.name }) }),
      );
      // A worker of its own reads each PDF that may be locked, and none is left behind.
      assert.equal(workers.filter((url) => url.includes("pdf-lock-worker")).length, 2);
      assert.equal(page.workers().length, 0);
      await page.locator("#composer").fill(WORDS.en);
      await page
        .getByRole("button", { name: say("composer.removePicture", { name: LOCKED.name }) })
        .click();
      await sendButton(page, say).click();
      const sent = say("feed.previewDocument", { name: open.name });
      await shown(page.locator("[data-part=feed]").getByRole("button", { name: sent }), {
        timeout: STEP_MS,
      });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
