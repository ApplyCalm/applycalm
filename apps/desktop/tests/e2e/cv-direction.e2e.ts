// Each line of the tailored CV's card runs in its own direction from the sheet's start edge, as the
// feed shows the application's own text (ARCHITECTURE §12, Next 343). An English line the tailoring
// writes into an Arabic CV ends with its full stop, and an Arabic line in an English CV the same,
// while a line of the CV with a word of the other language in it keeps the CV's direction.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts cv-direction
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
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
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// The card as each interface shows it, kept in apps/desktop/dist/e2e/cv-direction for the owner.
const shots = join(import.meta.dirname, "../../dist/e2e/cv-direction");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const PAGES = { link: forms.pageUrl("employer"), form: FORM };
type Language = "en" | "ar";
/** Lines the tailoring writes in the other language than the CV's, made up (AGENTS.md, rule 8). */
const WRITTEN = {
  ar: {
    summary: "Frontend engineer who builds the map renderers couriers read.",
    added: "Cut the map's first paint from 4 s to 2 s.",
    rewritten: "Built the courier map tools in WebGL.",
  },
  en: {
    summary: "مهندسة واجهات تبني محركات الخرائط التي يقرؤها السعاة.",
    added: "اختصرت زمن ظهور الخريطة من 4 ثوان إلى ثانيتين.",
    rewritten: "بنيت أدوات الخرائط للسعاة.",
  },
};
/** A line of the CV in its own language that starts with a word of the other, which is rewritten. */
const MIXED = {
  ar: "WebGL: بنيت أدوات الخرائط للسعاة.",
  en: "أطلس لومن: Built the courier map tools.",
};
/** The job's organisation, named in the other language than the CV's. */
const ORG = { ar: "Corvid Studio Ltd.", en: "شركة كورفيد." };
const turnsFor = (cv: Language) => [
  importTurn(cv, [MIXED[cv]], ORG[cv]),
  { calls: firstTurnCalls(FORM) },
  FIT_TURN,
  {
    calls: [
      {
        name: "ac_resume_propose_diff",
        arguments: {
          patches: [
            { kind: "replace_summary", text: WRITTEN[cv].summary, cites: [1] },
            { kind: "add_bullet", entry: 1, before: 1, text: WRITTEN[cv].added, cites: [1] },
            {
              kind: "rewrite_bullet",
              entry: 1,
              bullet: 1,
              text: WRITTEN[cv].rewritten,
              cites: [1],
            },
          ],
        },
      },
    ],
  },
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
    // Adding 0 turns a rounded -0 into 0, which strict equality tells apart.
    return { direction, markOnRight: last.left >= before.left, from: Math.round(from) + 0 };
  });

/** A line drawn in `direction` from the sheet's start, its full stop at its end. */
const runs = (direction: "ltr" | "rtl") => ({
  direction,
  markOnRight: direction === "ltr",
  from: 0,
});
const other = (cv: Language) => (cv === "ar" ? "ltr" : "rtl");

/** The tailored CV's card, with the feed at its end so each picture shows it at the same place. */
async function cardOf(page: Page, say: Say, summary: string) {
  await importCvs(page);
  const fit = await toFitCard(page, say, PAGES);
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  const card = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: say("cv.title") }) })
    .last();
  await shown(card.locator("ins", { hasText: summary }), { timeout: STEP_MS });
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
  return card;
}

for (const [language, appearance, cv] of [
  ["en", "light", "ar"],
  ["ar", "dark", "ar"],
  ["en", "light", "en"],
] as const) {
  void test(
    `in ${language}, the lines of ${cv === "ar" ? "an Arabic" : "an English"} CV's card each run in their own direction from the sheet's start`,
    LIMIT,
    async () => {
      const app = await appWith(
        `cv-direction-${language}-${cv}`,
        language,
        turnsFor(cv),
        appearance,
      );
      const say = messagesOf(language);
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 768 });
        const { summary, added, rewritten } = WRITTEN[cv];
        const card = await cardOf(page, say, summary);
        await attachmentShot(page, join(shots, `${language}-${cv}.png`));
        // The lines the tailoring wrote end with their full stop, from the sheet's start.
        assert.deepEqual(await drawn(card.locator("ins", { hasText: summary })), runs(other(cv)));
        assert.deepEqual(await drawn(card.locator("ins", { hasText: added })), runs(other(cv)));
        assert.deepEqual(await drawn(card.locator("ins", { hasText: rewritten })), runs(other(cv)));
        // The CV's own lines read in the CV's direction, from the same edge, the struck one too,
        // though it starts with a word of the other language.
        const own = runs(cv === "ar" ? "rtl" : "ltr");
        assert.deepEqual(await drawn(card.getByText(LUMEN[cv].line, { exact: true })), own);
        assert.deepEqual(await drawn(card.locator("del", { hasText: MIXED[cv] })), own);
        // The entry's heading starts with the organisation, which reads in its own direction.
        const org = card.locator("h3 bdi", { hasText: ORG[cv] });
        assert.deepEqual(await drawn(org), runs(other(cv)));
        // So do the lines the CV keeps as they were, all in English: the skills, name and title.
        for (const text of ["TypeScript · WebGL", "Rana Example", "Support engineer"]) {
          assert.deepEqual(await drawn(card.getByText(text, { exact: true })), runs("ltr"));
        }
        // Dropped, the summary is struck and still ends with its full stop, from the sheet's start.
        await card.getByRole("switch").first().click();
        const dropped = card.getByText(`${say("cv.droppedLine")} ${summary}`, { exact: true });
        await shown(dropped);
        assert.deepEqual(await drawn(dropped), runs(other(cv)));
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
