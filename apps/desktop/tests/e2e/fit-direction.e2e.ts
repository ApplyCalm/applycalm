// The fit card's reasons and points are the agent's words, which it is asked to write in the
// person's language. A line it writes all in the other one runs in its own direction from the
// card's start, so it ends with its full stop, as a CV's line does on the CV card (Next 346).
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
 * What the agent writes, made up (AGENTS.md, rule 8): in the other language than the interface's,
 * a reason long enough to wrap, a strength and a gap, and in the interface's own, a strength that
 * opens with a word of the other script.
 */
const OTHER = {
  ar: {
    own: "تبدأ بعمل الدعم الذي تطلبه الوظيفة",
    reason:
      "Its first lines are the support work this job asks for, in the posting's language, so whoever reads it first sees the billing questions it answered for two thousand shops.",
    strength: "Five years of front-end work.",
    gap: "No server work in the profile.",
    mixed: "TypeScript وReact لخمس سنوات.",
  },
  en: {
    own: OWN,
    reason:
      "تبدأ بعمل الدعم الذي تطلبه الوظيفة، وهي بلغة الإعلان، فيرى من يقرؤها أولًا أسئلة الفواتير التي أجابت عنها لألفي متجر قبل أي شيء آخر في السيرة.",
    strength: "خمس سنوات من العمل على الواجهات.",
    gap: "لا خبرة في إدارة الخوادم.",
    mixed: "دبي and Riyadh offices both appear in the profile.",
  },
};
const fitTurn = (language: "en" | "ar") => {
  const { own, reason, strength, gap, mixed } = OTHER[language];
  const reasons = language === "ar" ? [own, OWN, reason] : [own, reason];
  return {
    calls: [
      { name: "ac_resume_list", arguments: {} },
      {
        name: "ac_resume_propose",
        arguments: { cv: 2, reasons, fit: { strengths: [strength, mixed], gaps: [gap] } },
      },
    ],
  };
};

/**
 * How the card draws the text of the item `item`: its direction, whether its last mark is drawn to
 * the right of the letter before it, how far each of its lines starts from the item's start, in
 * whole pixels and once for each distance, and how far its text should start: past its icon and
 * the item's gap, which the text cannot move.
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
    // Pieces in two fonts on one line differ in top, so a line is the pieces its middle crosses.
    const lines: DOMRect[][] = [];
    for (const part of [...rangeOf(0, end).getClientRects()].filter((rect) => rect.width > 0)) {
      const middle = part.top + part.height / 2;
      const line = lines.find(([first]) => first && first.top <= middle && middle <= first.bottom);
      if (line) line.push(part);
      else lines.push([part]);
    }
    const box = found.getBoundingClientRect();
    const rtl = getComputedStyle(found).direction === "rtl";
    const icon = found.querySelector("svg")?.getBoundingClientRect();
    if (icon === undefined) throw new Error("The item has no icon");
    const gap = Number.parseFloat(getComputedStyle(found).columnGap);
    const from = (parts: DOMRect[]) =>
      Math.round(
        rtl
          ? box.right - Math.max(...parts.map((part) => part.right))
          : Math.min(...parts.map((part) => part.left)) - box.left,
      ) + 0;
    return {
      direction: getComputedStyle(text.parentElement).direction,
      markOnRight: last.left >= before.left,
      starts: [...new Set(lines.map(from))],
      edge: Math.round((rtl ? box.right - icon.left : icon.right - box.left) + gap) + 0,
      lines: lines.length,
    };
  });

for (const [language, appearance] of [
  ["ar", "dark"],
  ["en", "light"],
] as const) {
  void test(
    `in ${language}, a fit card line all in the other language runs in its own direction from the card's start, and one in the interface's keeps the card's`,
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
        const { own, reason, strength, gap, mixed } = OTHER[language];
        const item = (words: string) => card.locator("li", { hasText: words });
        await item(gap).scrollIntoViewIfNeeded({ timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${language}.png`));
        const side = language === "ar" ? "rtl" : "ltr";
        const other = language === "ar" ? "ltr" : "rtl";
        // The long reason wraps, so its lines show the edge each one starts from.
        const { lines } = await drawn(item(reason));
        assert.ok(lines > 1, `The reason runs on ${lines} line`);
        const expected = [
          ...[reason, strength, gap].map((words) => ({ words, direction: other })),
          ...[own, mixed].map((words) => ({ words, direction: side })),
        ];
        for (const { words, direction } of expected) {
          const seen = await drawn(item(words));
          assert.deepEqual(
            { direction: seen.direction, markOnRight: seen.markOnRight, starts: seen.starts },
            { direction, markOnRight: direction === "ltr", starts: [seen.edge] },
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
