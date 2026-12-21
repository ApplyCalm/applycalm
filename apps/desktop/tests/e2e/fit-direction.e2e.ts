// The fit card's reasons and points are the agent's words, which it is asked to write in the
// person's language. A line it writes in the other one runs in its own direction from the card's
// start, as the agent's messages do, so it ends with its full stop (Next 346).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts fit-direction
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, STEP_MS, watchFront } from "./app.ts";
import {
  appWith,
  attachmentShot,
  IMPORT_TURN,
  importCvs,
  REASONS,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// The card as each interface shows it, kept in apps/desktop/dist/e2e/fit-direction for the owner.
const shots = join(import.meta.dirname, "../../dist/e2e/fit-direction");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
const OWN = REASONS[0] ?? "";
/**
 * What the agent writes in the other language than the interface's, made up (AGENTS.md, rule 8):
 * a reason long enough to wrap, a strength and a gap.
 */
const OTHER = {
  ar: {
    own: "تبدأ بعمل الدعم الذي تطلبه الوظيفة",
    reason:
      "Its first lines are the support work this job asks for, in the posting's language, so whoever reads it first sees the billing questions it answered for two thousand shops.",
    strength: "Five years of front-end work.",
    gap: "No server work in the profile.",
  },
  en: {
    own: OWN,
    reason:
      "تبدأ بعمل الدعم الذي تطلبه الوظيفة، وهي بلغة الإعلان، فيرى من يقرؤها أولًا أسئلة الفواتير التي أجابت عنها لألفي متجر قبل أي شيء آخر في السيرة.",
    strength: "خمس سنوات من العمل على الواجهات.",
    gap: "لا خبرة في إدارة الخوادم.",
  },
};
const fitTurn = (language: "en" | "ar") => {
  const { own, reason, strength, gap } = OTHER[language];
  const reasons = language === "ar" ? [own, OWN, reason] : [own, reason];
  return {
    calls: [
      { name: "ac_resume_list", arguments: {} },
      {
        name: "ac_resume_propose",
        arguments: { cv: 2, reasons, fit: { strengths: [strength], gaps: [gap] } },
      },
    ],
  };
};

/**
 * How the card draws the text of the item `item`: its direction, whether its last mark is drawn to
 * the right of the letter before it, how far its last line starts from the item's start, in whole
 * pixels, and on how many lines it runs.
 */
const drawn = (item: Locator) =>
  item.evaluate((found) => {
    const walker = document.createTreeWalker(found, NodeFilter.SHOW_TEXT);
    let text: Text | undefined;
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node instanceof Text && node.data.trim() !== "") text = node;
    }
    if (text?.parentElement == null) throw new Error("The item has no text");
    const rangeOf = (start: number, end: number) => {
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, end);
      return range;
    };
    const end = text.data.trimEnd().length;
    const last = rangeOf(end - 1, end).getBoundingClientRect();
    const before = rangeOf(end - 2, end - 1).getBoundingClientRect();
    const rects = [...rangeOf(0, end).getClientRects()];
    const parts = rects.filter((part) => Math.abs(part.top - last.top) < 1);
    const box = found.getBoundingClientRect();
    const rtl = getComputedStyle(found).direction === "rtl";
    const from = rtl
      ? box.right - Math.max(...parts.map((part) => part.right))
      : Math.min(...parts.map((part) => part.left)) - box.left;
    const lines = new Set(rects.map((part) => Math.round(part.top))).size;
    return {
      direction: getComputedStyle(text.parentElement).direction,
      markOnRight: last.left >= before.left,
      from: Math.round(from) + 0,
      lines,
    };
  });

for (const [language, appearance] of [
  ["ar", "dark"],
  ["en", "light"],
] as const) {
  void test(
    `in ${language}, the fit card's reasons and points in the other language each run in their own direction from the card's start`,
    LIMIT,
    async () => {
      const turns = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, fitTurn(language)];
      const app = await appWith(`fit-direction-${language}`, language, turns, appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 768 });
        await importCvs(page);
        const card = await toFitCard(page, say, PAGES);
        const { own, reason, strength, gap } = OTHER[language];
        const item = (words: string) => card.locator("li", { hasText: words });
        await item(gap).scrollIntoViewIfNeeded({ timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${language}.png`));
        const start = (await drawn(item(own))).from;
        const other = language === "ar" ? "ltr" : "rtl";
        // The long reason wraps, so its last line shows the edge each line starts from.
        const { lines } = await drawn(item(reason));
        assert.ok(lines > 1, `The reason runs on ${lines} line`);
        for (const words of [reason, strength, gap]) {
          const { direction, markOnRight, from } = await drawn(item(words));
          assert.deepEqual(
            { direction, markOnRight, from },
            { direction: other, markOnRight: other === "ltr", from: start },
            words,
          );
        }
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
