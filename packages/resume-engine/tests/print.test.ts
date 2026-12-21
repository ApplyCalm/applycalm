import assert from "node:assert/strict";
import { test } from "node:test";
import { cvHtml, type PrintableCv } from "../src/print.ts";

// Made-up data only (AGENTS.md, rule 8).
const CV: PrintableCv = {
  language: "en",
  direction: "ltr",
  name: "Rana Example",
  title: "Support engineer",
  contact: ["rana@example.com", "+44 7700 900999", "Alexandria"],
  summary: "Support engineer who writes the help pages people read first.",
  skillsHeading: "Skills",
  skills: ["Writing", "SQL"],
  sections: [
    {
      heading: "Experience",
      entries: [
        {
          title: "Support engineer",
          org: "Orchard Lane",
          dates: "2021 to now",
          bullets: ["Answered billing questions for 2,000 shops.", "Wrote the help pages."],
        },
      ],
    },
  ],
};

const PLEX = { family: "IBM Plex Sans", weight: 400, source: "data:font/woff2;base64,AAAA" };
const FONTS = [PLEX];

void test("the page is in the CV's language and direction", () => {
  const html = cvHtml({ ...CV, language: "ar", direction: "rtl" }, FONTS);
  assert.match(html, /<html lang="ar" dir="rtl">/);
});

void test("the page is titled with the person's name, which becomes the PDF's title", () => {
  const html = cvHtml({ ...CV, name: "Rana <Example>" }, FONTS);
  assert.match(html, /<title>Rana &lt;Example&gt;<\/title>/);
});

void test("every line of the CV is on the page, in its order", () => {
  const html = cvHtml(CV, FONTS);
  const lines = [
    CV.name,
    CV.title,
    ...CV.contact,
    CV.summary,
    "Experience",
    "Support engineer",
    "Orchard Lane",
    "2021 to now",
    "Answered billing questions for 2,000 shops.",
    "Wrote the help pages.",
    "Skills",
    "Writing",
    "SQL",
  ];
  let from = html.indexOf("<body>");
  for (const line of lines) {
    const at = html.indexOf(line, from);
    assert.ok(at > from, `"${line}" is missing or out of order`);
    from = at;
  }
});

void test("text from the profile is shown as text, never read as markup", () => {
  const hostile = '<script>alert(1)</script></style><img src="https://example.com/x.png">';
  const html = cvHtml({ ...CV, summary: hostile, contact: [`"${hostile}`] }, FONTS);
  assert.doesNotMatch(html, /<script|<img|<\/style><img/i);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

void test("the page names each font it is given, and loads nothing else", () => {
  const html = cvHtml(CV, FONTS);
  assert.match(html, /@font-face \{ font-family: "IBM Plex Sans"; font-weight: 400;/);
  const sources = [...html.matchAll(/(?:src|href)\s*[=:]\s*(?:url\()?["']?([^"')\s]+)/g)];
  assert.deepEqual(
    sources.map((found) => found[1]),
    ["data:font/woff2;base64,AAAA"],
  );
});

void test("a font source that is not a data address is refused", () => {
  const remote = [{ family: "IBM Plex Sans", weight: 400, source: "https://example.com/f.woff2" }];
  assert.throws(() => cvHtml(CV, remote), /data address/);
});

void test("a face for some characters only names them, so another face of its family takes the rest", () => {
  const ranged = [{ ...PLEX, unicodeRange: "U+0100-02BA,U+1E00-1E9F" }];
  assert.match(
    cvHtml(CV, ranged),
    /format\("woff2"\); unicode-range: U\+0100-02BA,U\+1E00-1E9F; \}/,
  );
});

void test("a range of characters that is not a list of code points is refused", () => {
  const hostile = [{ ...PLEX, unicodeRange: "U+0100; } body { display: none" }];
  assert.throws(() => cvHtml(CV, hostile), /range of characters/);
});

void test("a CV with no summary, contact or skills leaves those parts out", () => {
  const html = cvHtml({ ...CV, summary: "", contact: [], skills: [] }, FONTS);
  assert.doesNotMatch(html, /class="summary"|class="contact"|class="skills"/);
});

void test("a contact line keeps its own direction, and a phone number reads left to right", () => {
  const cv = {
    ...CV,
    language: "ar",
    direction: "rtl" as const,
    contact: ["+44 7700 900999", "مانشستر"],
  };
  const html = cvHtml(cv, FONTS);
  assert.match(html, /<li><bdi dir="ltr">\+44 7700 900999<\/bdi><\/li>/);
  assert.match(html, /<li><bdi dir="rtl">مانشستر<\/bdi><\/li>/);
});

void test("a line whose letters are all of the other direction prints in it, as the CV card shows it", () => {
  const html = cvHtml({ ...CV, language: "ar", direction: "rtl", name: "رنا مثال" }, FONTS);
  assert.match(
    html,
    /<li><bdi dir="ltr">Answered billing questions for 2,000 shops\.<\/bdi><\/li>/,
  );
  assert.match(html, /<p class="summary"><bdi dir="ltr">Support engineer who writes/);
  // A line in the sheet's own letters needs no direction of its own.
  assert.match(html, /<h1>رنا مثال<\/h1>/);
  assert.doesNotMatch(cvHtml(CV, FONTS), /<bdi dir="rtl">/);
});
