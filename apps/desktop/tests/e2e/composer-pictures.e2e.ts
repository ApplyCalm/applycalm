// The pictures of the message box (docs/t3/composer.md §6), through the real app with the scripted
// stand-in for the agent, in English and in Arabic: the box takes none before the site is
// confirmed, then takes them by its chooser, a paste and a drop, shows them over the field, sends
// them with the words, and the feed and the next turn have them. It keeps pictures of the box and
// the feed in apps/desktop/dist/e2e/composer-pictures.
import assert from "node:assert/strict";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { count, isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, fitCard, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard, toldData, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  atOnce,
  drawnPng,
  drop,
  feedPictures,
  held,
  holds,
  hover,
  look,
  paste,
  pick,
  png,
  refusal,
} from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "composer-pictures",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const TAILOR_TURN = { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] };
const TURNS = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, FIT_TURN, TAILOR_TURN];
const WORDS = {
  en: "The form asks this. What should I answer?",
  ar: "يسأل النموذج هذا السؤال. بماذا أجيب؟",
};
/** A PDF by its first bytes, which is no picture. */
const PDF = { name: "cv.pdf", type: "application/pdf", bytes: [...Buffer.from("%PDF-1.7\n")] };

const Told = Schema.Struct({ pictures: Schema.optionalKey(Schema.Array(Schema.String)) });
const readTold = Schema.decodeUnknownSync(Schema.fromJsonString(Told));
/** The pictures each of the last two tasks the fake harness was given names. */
const toldPictures = (userData: string) =>
  toldData(userData)
    .slice(-2)
    .map((data) => readTold(data).pictures);

const field = (page: Page, say: Say) => page.getByRole("textbox", { name: say("composer.label") });
const sendButton = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.send") });

/** Sends the job link and waits for the site card, where the box takes no picture yet. */
async function toSiteCard(page: Page, say: Say) {
  await importCvs(page);
  await send(page, say, LINK);
  return siteCard(page, say, FORM);
}

/** Goes on to the fit card, where the box takes pictures. */
async function toFit(page: Page, say: Say): Promise<void> {
  const card = await toSiteCard(page, say);
  await card.getByRole("button", { name: say("site.confirm") }).click();
  await fitCard(page, say);
}

/** The messages the application the page shows keeps, each with the names of its pictures. */
const kept = async (page: Page) => {
  const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
  return view.messages.map(({ text, pictures }) => [text, pictures.map(({ name }) => name)]);
};

// Playwright copies the files into memory over CDP. Chromium needs the paths so a move
// between the start of the drag and the drop causes a real read failure.
async function dropWithMovedFile(page: Page, folder: string, moved: string) {
  const bytes = new Uint8Array(await drawnPng(page, "Which map?"));
  const paths = ["first.png", moved, "last.png"].map((name) => join(folder, name));
  for (const path of paths) writeFileSync(path, bytes);
  const chooser = await page.evaluateHandle(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.id = "drag-source";
    input.multiple = true;
    input.hidden = true;
    document.body.append(input);
    return input;
  });
  const session = await page.context().newCDPSession(page);
  try {
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: "#drag-source",
    });
    await session.send("DOM.setFileInputFiles", { nodeId, files: paths });
  } finally {
    await session.detach();
  }
  const drag = await chooser.evaluateHandle((input) => {
    const data = new DataTransfer();
    for (const file of input.files ?? []) data.items.add(file);
    input.remove();
    return data;
  });
  renameSync(join(folder, moved), join(folder, "elsewhere.png"));
  await page.locator("#composer").dispatchEvent("drop", { dataTransfer: drag });
}

async function tailorInReach(page: Page, say: Say) {
  const tailor = page.locator("[data-part=feed]").getByRole("button", { name: say("fit.tailor") });
  await tailor.evaluate((button) => button.scrollIntoView({ block: "nearest" }));
  const inReach = await tailor.evaluate((button) => {
    const room = button.closest("[data-part=feed]")?.getBoundingClientRect();
    const own = button.getBoundingClientRect();
    return room !== undefined && own.top >= room.top && own.bottom <= room.bottom;
  });
  assert.equal(inReach, true, "the box leaves no room in the feed for Tailor and fill");
  await shown(tailor);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a long file warning leaves the fit action within reach at the smallest size`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-name-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        await field(page, say).fill(Array.from({ length: 20 }, () => WORDS[language]).join("\n"));
        const moved = `${"W".repeat(250)}.png`;
        await dropWithMovedFile(page, freshFolder(`long-name-${language}`), moved);
        await holds(page, say, 2);
        await refusal(page, say("composer.refused.readFailed", { name: isolated(moved) }));
        await page.screenshot({ path: join(shots, `${language}-long.png`) });
        await setPageSize(page, { width: 960, height: 640 });
        await tailorInReach(page, say);
        await field(page, say).press("Shift+Tab");
        const warning = page.locator("[data-part=attach-refused]");
        assert.ok(await warning.evaluate((note) => document.activeElement === note));
        await page.keyboard.press("End");
        await shownWhen(page, () => {
          const note = document.querySelector("[data-part=attach-refused]");
          return (
            note &&
            note.scrollTop > 0 &&
            note.scrollTop + note.clientHeight >= note.scrollHeight - 1
          );
        });
        await tailorInReach(page, say);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a moved file is named and the pictures around it still send`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-moved-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        await field(page, say).fill(WORDS[language]);
        const moved = language === "en" ? "صورة.png" : `portfolio-${"a".repeat(60)}.png`;
        await dropWithMovedFile(page, freshFolder(`moved-files-${language}`), moved);
        await holds(page, say, 2);
        await refusal(page, say("composer.refused.readFailed", { name: isolated(moved) }));
        const names = ["first.png", "last.png"];
        assert.deepEqual(await held(page, say), names);
        assert.equal(await field(page, say).inputValue(), WORDS[language]);
        await page.screenshot({ path: join(shots, `${language}-moved.png`) });
        await sendButton(page, say).click();
        await shown(page.locator("[data-part=feed]").getByText(WORDS[language], { exact: true }));
        assert.deepEqual(await kept(page), [[WORDS[language], names]]);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, the box takes no picture before the site is confirmed, then takes them by its chooser, a paste and a drop`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-pictures-take-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        const card = await toSiteCard(page, say);
        const form = await drawnPng(page, "Why do you want this job?");
        await drop(page, png("early.png", form));
        await refusal(page, say("composer.refused.early"));
        assert.deepEqual(await held(page, say), []);
        await page.screenshot({ path: join(shots, `${language}-early.png`) });
        await card.getByRole("button", { name: say("site.confirm") }).click();
        await fitCard(page, say);
        await shown(page.getByText(say("composer.toProviderWithPictures"), { exact: true }));
        // The line that said "not yet" goes with the yes to the site.
        assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
        // A file that is no picture is named, and the pictures picked with it still join.
        await pick(page, [png("question.png", form), PDF, png("form.png", form)]);
        await holds(page, say, 2);
        await refusal(page, say("composer.refused.kind", { name: "cv.pdf" }));
        await page.screenshot({ path: join(shots, `${language}-refused.png`) });
        await page
          .getByRole("button", { name: say("composer.removePicture", { name: "question.png" }) })
          .click();
        await holds(page, say, 1);
        assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
        assert.equal(
          await field(page, say).evaluate((box) => box === document.activeElement),
          true,
        );
        assert.equal(await paste(page, png("pasted.png", form)), true);
        await holds(page, say, 2);
        await drop(page, png("dropped.png", form));
        await holds(page, say, 3);
        assert.deepEqual(await held(page, say), ["form.png", "pasted.png", "dropped.png"]);
        // Pictures go with words, and the empty field says so.
        assert.equal(await sendButton(page, say).isDisabled(), true);
        assert.equal(
          await field(page, say).getAttribute("placeholder"),
          say("composer.placeholderPictures"),
        );
        await page.screenshot({ path: join(shots, `${language}-strip.png`) });
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a message's pictures show over its words in the feed, two presses of Enter send it once, and the next turn is told them`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-pictures-send-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        const form = await drawnPng(page, "Why do you want this job?");
        await pick(page, [png("question.png", form)]);
        await holds(page, say, 1);
        await field(page, say).fill(WORDS[language]);
        await field(page, say).press("Enter");
        const bubbles = page.locator('[data-from="person"]');
        await shown(bubbles.getByText(WORDS[language], { exact: true }), { timeout: STEP_MS });
        const three = ["form.png", "salary.png", "dates.png"];
        await pick(
          page,
          three.map((name) => png(name, form)),
        );
        await holds(page, say, 3);
        await field(page, say).fill(`${WORDS[language]} 2`);
        // Both presses come before the page draws again.
        await field(page, say).evaluate((box) => {
          const press = { key: "Enter", bubbles: true, cancelable: true };
          box.dispatchEvent(new KeyboardEvent("keydown", press));
          box.dispatchEvent(new KeyboardEvent("keydown", press));
        });
        await shown(bubbles.getByText(`${WORDS[language]} 2`, { exact: true }), {
          timeout: STEP_MS,
        });
        await shown(page.locator("[data-part=pictures] img").nth(3), { timeout: STEP_MS });
        assert.deepEqual(await feedPictures(page), [
          [{ name: "question.png", drawn: true }],
          three.map((name) => ({ name, drawn: true })),
        ]);
        assert.deepEqual(await kept(page), [
          [WORDS[language], ["question.png"]],
          [`${WORDS[language]} 2`, three],
        ]);
        assert.deepEqual(await held(page, say), []);
        assert.equal(await field(page, say).inputValue(), "");
        await page.screenshot({ path: join(shots, `${language}-feed.png`) });
        // The fit turn ran before the pictures. The tailoring turn is the first to be told them.
        await page
          .locator("article")
          .getByRole("button", { name: say("fit.tailor") })
          .click();
        await untilKind(page, "tailor");
        assert.deepEqual(toldPictures(app.userData), [undefined, ["question.png", ...three]]);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, pictures the application has no room for come back to the box with their words`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-pictures-full-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        const form = await drawnPng(page, "Why do you want this job?");
        const named = (from: number, to: number) =>
          Array.from({ length: to - from }, (_, at) => png(`form-${from + at + 1}.png`, form));
        await pick(page, named(0, 3));
        await holds(page, say, 3);
        await field(page, say).fill(WORDS[language]);
        await sendButton(page, say).click();
        await shown(page.locator("[data-part=pictures] img").nth(2), { timeout: STEP_MS });
        // The box may hold 18 more, and the application 17.
        await pick(page, named(3, 21));
        await holds(page, say, 18);
        await field(page, say).fill(`${WORDS[language]} 2`);
        await sendButton(page, say).click();
        await refusal(page, say("composer.refused.count", { max: count(20, language) }));
        await holds(page, say, 18);
        assert.equal(await field(page, say).inputValue(), `${WORDS[language]} 2`);
        // The message that was refused is kept in no part.
        assert.deepEqual(
          (await kept(page)).map(([text]) => text),
          [WORDS[language]],
        );
        await page.screenshot({ path: join(shots, `${language}-full.png`) });
        // Pictures attached while the answer is on its way stay beside those that come back only
        // while they fit: the box never holds more than a message may carry.
        await atOnce(page, { send: true, drop: named(21, 24) });
        await holds(page, say, 20);
        await refusal(page, say("composer.refused.count", { max: count(20, language) }));
        assert.equal(await field(page, say).inputValue(), `${WORDS[language]} 2`);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a full message at the smallest window leaves the fit card's Tailor and fill in reach`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-pictures-small-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await toFit(page, say);
        const form = await drawnPng(page, "Why do you want this job?");
        await pick(
          page,
          Array.from({ length: 20 }, (_, at) => png(`form-${at + 1}.png`, form)),
        );
        await holds(page, say, 20);
        await field(page, say).fill(Array.from({ length: 20 }, () => WORDS[language]).join("\n"));
        // The card holds the step's one action (DESIGN.md), so the box never takes the whole feed.
        await tailorInReach(page, say);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a message waits for a picture still being read, a reason stays beside a picture read after it, and a file that is no picture takes no picture's place`,
    LIMIT,
    async () => {
      const app = await appWith(`composer-pictures-reading-${language}`, language, TURNS);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFit(page, say);
        const form = await drawnPng(page, "Why do you want this job?");
        // With the field out of focus, the box's own edge and ground show.
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
        const rest = await look(page);
        await hover(page, png("first.png", form));
        const under = await look(page);
        assert.notEqual(under.edge, rest.edge);
        assert.notEqual(under.ground, rest.ground);
        await page.screenshot({ path: join(shots, `${language}-over.png`) });
        await atOnce(page, { drop: [png("first.png", form)] });
        await holds(page, say, 1);
        await field(page, say).fill(WORDS[language]);
        // The press comes before the dropped file is read, and the words wait for it.
        await atOnce(page, { drop: [png("second.png", form)], enter: true });
        await holds(page, say, 2);
        assert.equal(await field(page, say).inputValue(), WORDS[language]);
        assert.deepEqual(await kept(page), []);
        await atOnce(page, { drop: [PDF], paste: [png("third.png", form)] });
        await holds(page, say, 3);
        await refusal(page, say("composer.refused.kind", { name: "cv.pdf" }));
        // The box has room for 17 more, and the file that is no picture takes none of it.
        const more = Array.from({ length: 17 }, (_, at) => png(`form-${at + 1}.png`, form));
        await pick(page, [PDF, ...more]);
        await holds(page, say, 20);
        await refusal(page, say("composer.refused.kind", { name: "cv.pdf" }));
        assert.equal(await sendButton(page, say).isDisabled(), false);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
