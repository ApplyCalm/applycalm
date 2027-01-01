// A scripted phone sees the CV before it approves it, page by page as pictures (ARCHITECTURE §8):
// the PDF ApplyCalm makes from the changes kept, or the person's own file. Then it approves, and
// the file kept is the one it saw. The window is closed meanwhile, as pages are drawn in windows of
// their own. The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
// The languages a phone offers for the CV are held against a page's own here, as only Electron has
// the language data the desktop shows. Bun's differs from one system to the next.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-cv-pages
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { CvPage, type PagePicture } from "@applycalm/core/phone-link/job";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { languageChoices } from "../../../mobile/src/language-choices.ts";
import { nameOfLanguage } from "../../../mobile/src/language-names.ts";
import NAMES from "../../../mobile/src/language-names.json" with { type: "json" };
import { writtenFromRight } from "../../../mobile/src/languages.ts";
import { languageChoices as desktops } from "../../src/renderer/language-names.ts";
import { LANGUAGES } from "../../src/shared/languages.ts";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, startApp, watchFront } from "./app.ts";
import { AWAY, firstClose, iconShown } from "./close-steps.ts";
import { drawnPages } from "./draw-run.ts";
import { handoff, read, SUMMARY, turnsIn } from "./fill-steps.ts";
import { importTurn } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { approves, confirmsSite, type Person, readsChanges, withPhone } from "./phone-person.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
// The file fit-steps.ts imports both CVs from.
const GIVEN = readFileSync(
  join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures/cv.pdf"),
);
const readPage = Schema.decodeUnknownSync(CvPage);

/** What the computer answers to `asked`, which must be a picture. */
async function seen({ call }: Person, asked: Schema.Json) {
  const answer = await call("cvPage", asked);
  assert.ok(answer.done);
  const page = readPage(answer.value);
  if (typeof page === "string") throw new Error(`No picture: ${page}`);
  return page;
}

/** The languages with `codes` by name, as `page` itself names them, orders them and begins them. */
const inPage = (page: Page, codes: readonly string[], language: string) =>
  page.evaluate(
    ([all, shown]) => {
      const names = new Intl.DisplayNames(shown, { type: "language", fallback: "none" });
      return all
        .map((code) => ({
          code,
          name: names.of(code) ?? "",
          right: new Intl.Locale(code).getTextInfo().direction === "rtl",
        }))
        .toSorted((a, b) => a.name.localeCompare(b.name, shown));
    },
    [codes, language] as const,
  );

void test(
  "a phone names, orders and begins every language as the computer does",
  LIMIT,
  async () => {
    const settings = { language: "en", appearance: "light" } as const;
    const app = await startApp(freshFolder("phone-languages"), settings);
    try {
      for (const language of LANGUAGES) {
        const codes = Object.keys(NAMES[language]);
        const phones = codes.map((code) => ({
          code,
          name: nameOfLanguage(code, language),
          right: writtenFromRight(code),
        }));
        assert.deepEqual(phones, await inPage(app.page, codes, language));
        for (const first of [
          ["de", "ar", "de"],
          ["en"],
          ["fr", "ur"],
          ["English", "الألمانية", "fr"],
        ])
          assert.deepEqual(
            languageChoices(first, language),
            desktops([...first, ...LANGUAGES], language),
          );
      }
    } finally {
      await app.close();
    }
  },
);

/** One line of made-up work, which takes two lines of a page. */
const DREW = {
  en: (at: number) =>
    `Drew map ${at}, which shows couriers the shortest way between the stores and the homes at each hour of the day, and read it with them on the road.`,
  ar: (at: number) =>
    `رسمت الخريطة ${at} التي تبيّن للسعاة أقصر طريق بين المتاجر والبيوت في كل ساعة من ساعات اليوم، ثم قرأتها معهم على الطريق خلال جولات التوصيل الطويلة بين أحياء المدينة.`,
};

/** A screen reader gets every line of `lines`, in order, from the pages of a longer CV. */
function heard(language: "en" | "ar", pages: readonly PagePicture[], lines: readonly string[]) {
  const [first, ...later] = pages;
  if (language === "en") {
    for (const { text, onFirst } of pages) {
      assert.notEqual(text, "");
      assert.equal(onFirst, undefined);
    }
    return;
  }
  // PDF.js misreads Arabic, so the first page has the CV's own lines, and the others say so.
  const said = first?.text.split("\n") ?? [];
  assert.deepEqual(
    said.filter((line) => lines.includes(line)),
    lines,
  );
  assert.equal(first?.onFirst, later.length > 0 ? true : undefined);
  for (const { text, onFirst } of later) assert.deepEqual([text, onFirst], ["", true]);
}

for (const [language, more] of [
  ["ar", 0],
  ["ar", 29],
  ["en", 29],
] as const)
  void test(
    `in ${language}, a phone sees each page of a CV with ${more} more lines, approves it, and that CV is saved`,
    LIMIT,
    async () => {
      const done = "Read the form, then submit.";
      const [, ...rest] = turnsIn(language, FORM, [
        { calls: [read, handoff("ready_to_submit", done)] },
      ]);
      const drew = Array.from({ length: more }, (_, at) => DREW[language](at + 1));
      const turns = [importTurn(language, drew), ...rest];
      const name = `phone-pages-${language}-${more}`;
      const { app, say, person, folder } = await withPhone(name, language, turns, { start: AWAY });
      const { call, waitsFor, job } = person;
      try {
        await send(app.page, say, FORM);
        const application = await confirmsSite(person, FORM);
        const { revision, sections, pictured } = await readsChanges(person, application);
        assert.equal(pictured, true);
        const lines = sections.flatMap((section) => section.lines);
        const kept = [...new Set(lines.flatMap(({ change }) => (change ? [change.index] : [])))];
        const approval = { application, kept, revision, own: false };
        const tailored = await seen(person, { ...approval, page: 1 });
        assert.ok(tailored.text.includes(SUMMARY));
        assert.equal(tailored.pages > 1, more > 0);
        const saw = [tailored];
        for (let page = 2; page <= tailored.pages; page += 1)
          saw.push(await seen(person, { ...approval, page }));
        heard(language, saw, drew);
        await firstClose(app.page, say, folder, 0);
        await iconShown(folder);
        // Each choice of the card makes a file of its own, and the picture follows it.
        const without = await seen(person, { ...approval, kept: [], page: 1 });
        assert.ok(!without.text.includes(SUMMARY));
        const own = await seen(person, { ...approval, kept: [], own: true, page: 1 });
        const [given] = (await drawnPages(`given-${name}`, GIVEN)).pages;
        assert.equal(own.jpeg, given?.jpeg);
        // A page the CV has not, and a card that changed since, show nothing.
        assert.equal((await call("cvPage", { ...approval, page: tailored.pages + 1 })).done, false);
        const old = { ...approval, revision: "0".repeat(64), page: 1 };
        assert.deepEqual(await call("cvPage", old).then((one) => one.done && one.value), "changed");

        assert.equal(await approves(person, approval), true);
        await waitsFor("ready");
        const saved = await call("savedCvPdf", application);
        assert.ok(saved.done);
        const sent = Buffer.from(Schema.decodeUnknownSync(Schema.String)(saved.value), "base64");
        const { pages } = await drawnPages(`sent-${name}`, sent);
        assert.deepEqual(
          pages.map(({ jpeg }) => jpeg),
          saw.map(({ jpeg }) => jpeg),
        );
        // What was approved waits no more, so its pages are not to be had.
        const late = await call("cvPage", { ...approval, page: 1 });
        assert.deepEqual(late.done && late.value, "notWaiting");
        assert.equal((await job(application)).cvSaved, true);
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
