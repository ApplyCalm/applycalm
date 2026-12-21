// Each line of the tailored CV's card runs in its own direction from the sheet's start edge, as the
// feed shows the application's own text (ARCHITECTURE §12, Next 343). An English line the tailoring
// writes into an Arabic CV ends with its full stop, and the Arabic lines read right to left.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts cv-direction
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  importCvs,
  importTurn,
  LUMEN,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// The card as each interface shows it, kept in apps/desktop/dist/e2e/cv-direction for the owner.
const shots = join(import.meta.dirname, "../../dist/e2e/cv-direction");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
// Made-up data only (AGENTS.md, rule 8): lines in English the tailoring writes into an Arabic CV.
const SUMMARY = "Frontend engineer who builds the map renderers couriers read.";
const ADDED = "Cut the map's first paint from 4 s to 2 s.";
const PATCHES = [
  { kind: "replace_summary", text: SUMMARY, cites: [1] },
  { kind: "add_bullet", entry: 1, before: 1, text: ADDED, cites: [1] },
];
const TURNS = [
  importTurn("ar"),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: PATCHES } }] },
  // Approve CV would start the fill turn, which fill.e2e.ts tests. Here it fills nothing.
  { calls: [] },
];

/**
 * How the page draws the text of `line`: its direction, whether its last mark is drawn to the right
 * of the letter before it, and how far, in whole pixels, its last line ends from the sheet's start.
 */
const drawn = (line: Locator) =>
  line.evaluate((found) => {
    const walker = document.createTreeWalker(found, NodeFilter.SHOW_TEXT);
    let text: Text | undefined;
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node instanceof Text && node.data.trim() !== "") text = node;
    }
    const sheet = found.closest("div[lang]");
    if (text === undefined || sheet === null) throw new Error("The line has no text on a sheet");
    const rangeOf = (start: number, end: number) => {
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, end);
      return range;
    };
    const end = text.data.trimEnd().length;
    const last = rangeOf(end - 1, end).getBoundingClientRect();
    const before = rangeOf(end - 2, end - 1).getBoundingClientRect();
    // The parts of the last line, each run of one direction a part, which ends at the sheet's start.
    const parts = [...rangeOf(0, end).getClientRects()].filter(
      (part) => Math.abs(part.top - last.top) < 1,
    );
    const box = sheet.getBoundingClientRect();
    const inset = Number.parseFloat(getComputedStyle(sheet).paddingInlineStart);
    const rtl = getComputedStyle(sheet).direction === "rtl";
    const from = rtl
      ? box.right - inset - Math.max(...parts.map((part) => part.right))
      : Math.min(...parts.map((part) => part.left)) - box.left - inset;
    const direction = getComputedStyle(found).direction;
    return { direction, markOnRight: last.left >= before.left, from: Math.round(from) };
  });

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language}, the lines of an Arabic CV's card each run in their own direction from the sheet's start`,
    LIMIT,
    async () => {
      const app = await appWith(`cv-direction-${language}`, language, TURNS, appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 768 });
        await importCvs(page);
        const fit = await toFitCard(page, say, PAGES);
        await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
        const card = page
          .locator("section")
          .filter({ has: page.getByRole("heading", { name: say("cv.title") }) })
          .last();
        const summary = card.locator("ins", { hasText: SUMMARY });
        await shown(summary, { timeout: STEP_MS });
        // The feed at its end, so each picture shows the card at the same place.
        const feed = page.locator("[data-part=feed]");
        await feed.evaluate((part) => part.scrollTo({ top: part.scrollHeight }));
        await shownWhen(
          page,
          () => {
            const part = document.querySelector("[data-part=feed]");
            return part !== null && part.scrollHeight - part.clientHeight - part.scrollTop <= 1;
          },
          {},
          { timeout: STEP_MS },
        );
        await attachmentShot(page, join(shots, `${language}.png`));
        // The English lines the tailoring wrote end with their full stop, from the sheet's start.
        const english = { direction: "ltr", markOnRight: true, from: 0 };
        assert.deepEqual(await drawn(summary), english);
        assert.deepEqual(await drawn(card.locator("ins", { hasText: ADDED })), english);
        // A line the CV keeps as it was runs in its own direction too: the skills in English.
        const skills = card.getByText("TypeScript · WebGL", { exact: true });
        assert.deepEqual((await drawn(skills)).direction, "ltr");
        // The CV's Arabic line reads right to left, its full stop at its end on the left.
        const arabic = card.getByText(LUMEN.ar.line, { exact: true });
        assert.deepEqual(await drawn(arabic), { direction: "rtl", markOnRight: false, from: 0 });
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
