// What a site card tells the person before they answer. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { siteAbout, siteAnswers, siteWords } from "../../../src/screens/application/site-words.ts";
import { wordsIn } from "../../../src/words.ts";

const SITE = {
  address: "https://vacancies.gov.qz/jobs/4821",
  domain: "vacancies.gov.qz",
  asked: "2026-12-25T08:00:00.000Z",
};
const BOARD = { ...SITE, board: true } as const;
const FRAMED = { ...SITE, framed: true } as const;
const PORTAL = { ...SITE, board: true, portal: true } as const;

void test("a portal's card says who fills it, and that its form on Ashby saves each answer", () => {
  const { t } = wordsIn("en");
  assert.deepEqual(siteAbout(t, PORTAL), [t("site.portal")]);
  assert.deepEqual(siteAbout(t, { ...PORTAL, ashby: true }), [t("site.portal"), t("site.ashby")]);
});

void test("a job board's card and an employer's say what they did before", () => {
  const { t } = wordsIn("en");
  assert.deepEqual(siteAbout(t, { ...SITE, board: true }), [t("site.board"), t("site.boardRisk")]);
  assert.deepEqual(siteAbout(t, { ...SITE, framed: true, ashby: true }), [
    t("site.framed"),
    t("site.ashby"),
  ]);
  assert.deepEqual(siteAbout(t, SITE), []);
});

void test("a portal's card offers by hand, and to say it is none, and never the agent's fill", () => {
  const { t } = wordsIn("en");
  assert.deepEqual(siteAnswers(t, PORTAL), [
    { label: "I’ll apply myself", confirmed: false },
    { label: "Not a government portal", confirmed: true },
  ]);
});

void test("any other card offers the agent's fill first, and a no after it", () => {
  const { t } = wordsIn("en");
  for (const site of [SITE, BOARD, FRAMED]) {
    const { confirm, reject } = siteWords(t, site);
    assert.deepEqual(siteAnswers(t, site), [
      { label: confirm, confirmed: true },
      { label: reject, confirmed: false },
    ]);
  }
});

void test("each kind of site has its own question, and words for its two answers", () => {
  const { t } = wordsIn("en");
  assert.deepEqual(siteWords(t, SITE), {
    question: "Is this the employer’s site?",
    confirm: "This is the employer’s site",
    reject: "Not this site",
  });
  assert.deepEqual(siteWords(t, BOARD), {
    question: "Let the agent fill this job board’s form?",
    confirm: "Fill it for me",
    reject: "I’ll apply myself",
  });
  const framed = siteWords(t, FRAMED);
  assert.equal(framed.question, "Let the agent fill the form from this site?");
  const questions = [SITE, BOARD, FRAMED, PORTAL].map((site) => siteWords(t, site).question);
  assert.equal(new Set(questions).size, questions.length);
});
