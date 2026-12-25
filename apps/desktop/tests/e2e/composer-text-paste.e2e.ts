// A paste too long for a message becomes a text file of the draft, as in T3 Code, and goes with the
// message (docs/t3/composer.md). A test makes the paste event, so no test touches the clipboard.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { count, megabytes } from "../../src/renderer/format.ts";
import { chordLabel, PASTE_INLINE } from "../../src/renderer/shortcuts.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { sendButton, toFit, toSiteCard, TURNS, WORDS } from "./composer-picture-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { toldData, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import type { Say } from "./messages.ts";
import { drawnPng, held, holds, paste, pick, png, refusal } from "./picture-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/composer-text-paste");
mkdirSync(shots, { recursive: true });
const NAME = "pasted-text.txt";
// Made-up data only (AGENTS.md, rule 8).
const LONG = {
  en: "Kestrel Maps asks for a page on one project.\n".repeat(120),
  ar: "تطلب خرائط المثال صفحة عن مشروع واحد.\n".repeat(120),
};
const LOOKS = [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const;

/** Pastes `text` into the field, after the key that keeps it there when `inline`, and answers whether the box took it. */
const pasteText = (page: Page, text: string, inline = false): Promise<boolean> =>
  page.locator("#composer").evaluate(
    (field, pasted) => {
      const once = { bubbles: true, cancelable: true };
      const mac = navigator.platform.startsWith("Mac");
      const chord = { key: "V", code: "KeyV", shiftKey: true, metaKey: mac, ctrlKey: !mac };
      if (pasted.inline) field.dispatchEvent(new KeyboardEvent("keydown", { ...once, ...chord }));
      const data = new DataTransfer();
      data.setData("text/plain", pasted.text);
      const event = new ClipboardEvent("paste", { ...once, clipboardData: data });
      field.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { text, inline },
  );

const foldedWords = (say: Say) =>
  say("composer.folded", {
    name: `\u2068${NAME}\u2069`,
    shortcut: chordLabel(PASTE_INLINE, process.platform === "darwin", {
      ctrl: say("frame.keyCtrl"),
      shift: say("frame.keyShift"),
    }),
  });

for (const [language, appearance] of LOOKS) {
  void test(
    `in ${language} and ${appearance}, a paste too long for a message is attached and reaches the agent`,
    LIMIT,
    async () => {
      const label = `${language}-${appearance}`;
      const app = await appWith(`text-paste-${label}`, language, TURNS, appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        await page.locator("#composer").fill(WORDS[language]);
        assert.equal(await pasteText(page, LONG[language]), true);
        const note = page.locator("[data-part=paste-folded]");
        await shown(note.getByText(foldedWords(say), { exact: true }));
        assert.equal(await page.locator("#composer").inputValue(), WORDS[language]);
        await attachmentShot(page, join(shots, `${label}-draft.png`));
        const opener = page.getByRole("button", {
          name: say("composer.previewPicture", { name: NAME }),
        });
        await opener.press("Enter");
        const dialog = page.getByRole("dialog", { name: NAME });
        const words = dialog.locator("[data-part=draft-text]");
        await shown(words);
        assert.equal(await words.textContent(), LONG[language]);
        await attachmentShot(page, join(shots, `${label}-preview.png`));
        await setPageSize(page, { width: 960, height: 640 });
        await shown(words);
        await attachmentShot(page, join(shots, `${label}-preview-small.png`));
        await page.keyboard.press("Escape");
        await shown(dialog, { state: "detached" });
        await sendButton(page, say).click();
        const feed = page.locator("[data-part=feed]");
        const name = say("feed.previewDocument", { name: NAME });
        await shown(feed.getByRole("button", { name }), { timeout: STEP_MS });
        assert.equal(await note.textContent(), "");
        await feed.getByRole("button", { name: say("fit.tailor") }).click();
        await untilKind(page, "tailor");
        const told: unknown = JSON.parse(toldData(app.userData).at(-1) ?? "");
        assert.ok(typeof told === "object" && told !== null && "documents" in told);
        assert.deepEqual(told.documents, [{ name: NAME, text: LONG[language] }]);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a box that is held takes no paste, long or with a picture", LIMIT, async () => {
  const app = await appWith("text-paste-held", "en", TURNS);
  const say = messagesOf("en");
  try {
    const { page } = app;
    await toFit(page, say);
    const field = page.locator("#composer");
    // The box is held for a moment only (edit-from.ts), too short for a test to paste in.
    await field.evaluate((own) => own.toggleAttribute("readonly", true));
    assert.equal(await pasteText(page, LONG.en), false);
    assert.equal(await page.locator("[data-part=paste-folded]").textContent(), "");
    await paste(page, png("held.png", await drawnPng(page, "Held")));
    await field.evaluate((own) => own.toggleAttribute("readonly", false));
    await paste(page, png("free.png", await drawnPng(page, "Free")));
    await holds(page, say, 1);
    assert.deepEqual(await held(page, say), ["free.png"]);
  } finally {
    await app.close();
  }
});

void test(
  "the key keeps a long paste in the message, and a second one takes a name of its own",
  LIMIT,
  async () => {
    const app = await appWith("text-paste-inline", "en", TURNS);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFit(page, say);
      assert.equal(await pasteText(page, LONG.en, true), false);
      assert.equal(await pasteText(page, "A short line."), false);
      assert.equal(await pasteText(page, LONG.en), true);
      assert.equal(await pasteText(page, LONG.en), true);
      const files = page.getByRole("list", { name: say("composer.documents") });
      await shown(files.getByText("pasted-text-2.txt", { exact: true }));
      assert.equal(await files.getByRole("listitem").count(), 2);
      assert.equal(await pasteText(page, "a".repeat(20_001)), true);
      await refusal(page, say("composer.refused.pasteLong", { max: count(20_000, "en") }));
      assert.equal(await files.getByRole("listitem").count(), 2);
      await attachmentShot(page, join(shots, "en-refused.png"));
    } finally {
      await app.close();
    }
  },
);

/** Presses Send and pastes `text` in one task, so the paste comes before the app answers. */
const sendThenPaste = (page: Page, text: string) =>
  page.locator("#composer").evaluate((field, pasted) => {
    const send = field.closest("form")?.querySelector("button[type=submit]");
    if (!(send instanceof HTMLButtonElement)) throw new Error("The box has no Send");
    send.click();
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", pasted);
    const once = { bubbles: true, cancelable: true };
    field.dispatchEvent(new ClipboardEvent("paste", { ...once, clipboardData }));
  }, text);

void test(
  "a long paste made while a full message is refused stays beside its files, and Send waits for room",
  LIMIT,
  async () => {
    const app = await appWith("text-paste-refused", "en", TURNS);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFit(page, say);
      const drawn = await drawnPng(page, "Garden plan");
      const scan = {
        name: "scan.pdf",
        type: "application/pdf",
        bytes: [
          ...readFileSync(
            join(
              import.meta.dirname,
              "../../../../packages/resume-engine/tests/fixtures/blank.pdf",
            ),
          ),
        ],
      };
      await pick(page, [
        ...Array.from({ length: 19 }, (_, at) => png(`plan-${at}.png`, drawn)),
        scan,
      ]);
      const files = page.getByRole("list", { name: say("composer.documents") });
      await shown(files.getByText(scan.name, { exact: true }), { timeout: STEP_MS });
      await page.locator("#composer").fill(WORDS.en);
      await sendThenPaste(page, LONG.en);
      await refusal(page, say("composer.refused.noText", { name: scan.name }));
      await holds(page, say, 19);
      await shown(files.getByText(NAME, { exact: true }));
      const why = say("composer.off.room", { max: count(20, "en"), size: megabytes(20, "en") });
      await shown(page.getByText(why, { exact: true }));
      assert.equal(await sendButton(page, say).isDisabled(), true);
      assert.equal(await sendButton(page, say).getAttribute("title"), why);
      await attachmentShot(page, join(shots, "en-past-room.png"));
      const remove = say("composer.removePicture", { name: scan.name });
      await page.getByRole("button", { name: remove }).click();
      await sendButton(page, say).click();
      const sent = page.locator("[data-part=feed]");
      const name = say("feed.previewDocument", { name: NAME });
      await shown(sent.getByRole("button", { name }), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test(
  "before the site is confirmed a long paste is refused and nothing joins the box",
  LIMIT,
  async () => {
    const app = await appWith("text-paste-early", "en", TURNS);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toSiteCard(page, say);
      assert.equal(await pasteText(page, LONG.en), true);
      await refusal(page, say("composer.refused.pasteOver", { max: count(4000, "en") }));
      assert.equal(await page.getByRole("list", { name: say("composer.documents") }).count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
