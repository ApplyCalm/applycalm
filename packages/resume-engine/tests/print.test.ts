import assert from "node:assert/strict";
import { test } from "node:test";
import { cvHtml, directionOf, type PrintableCv } from "../src/print.ts";
import { CV_TEMPLATES } from "../src/templates.ts";

// Made-up data only (AGENTS.md, rule 8).
const CV: PrintableCv = {
  template: "clean-classic",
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

void test("digits of another script give a line no direction", () => {
  for (const line of ["+١٢٣ ٤٥٦", "+۱۲۳", "+44 7700", "٣ weeks"])
    assert.equal(directionOf(line), "ltr", line);
  assert.equal(directionOf("٣ أسابيع"), "rtl");
});

void test("a line's first letter gives its direction in any writing", () => {
  for (const line of ["Москва مرحبا", "東京 مرحبا", "Αθήνα שלום"])
    assert.equal(directionOf(line), "ltr", line);
  for (const line of ["مرحبا Москва", "مرحبا 東京", "שלום Αθήνα", "+44 مرحبا London"])
    assert.equal(directionOf(line), "rtl", line);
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

void test("the name, the title, the skills and an entry's head each take their own direction too", () => {
  const entry = { title: "Frontend engineer (contract)", org: "Acme Inc.", bullets: [] };
  const arabic = cvHtml(
    {
      ...CV,
      language: "ar",
      direction: "rtl",
      name: "Maya Haddad",
      title: "Frontend engineer (contract)",
      skills: ["C++", "تصميم الواجهات"],
      sections: [{ heading: "الخبرة", entries: [{ ...entry, dates: "2019 إلى 2022" }] }],
    },
    FONTS,
  );
  assert.match(arabic, /<h1><bdi dir="ltr">Maya Haddad<\/bdi><\/h1>/);
  assert.match(
    arabic,
    /<p class="title"><bdi dir="ltr">Frontend engineer \(contract\)<\/bdi><\/p>/,
  );
  assert.match(arabic, /<li><bdi dir="ltr">C\+\+<\/bdi><\/li><li>تصميم الواجهات<\/li>/);
  assert.match(
    arabic,
    /<span class="role"><bdi dir="ltr">Frontend engineer \(contract\)<\/bdi><\/span><span class="org"><bdi dir="ltr">Acme Inc\.<\/bdi><\/span><span class="dates">2019 إلى 2022<\/span>/,
  );
  // On an English sheet, an Arabic line runs right to left.
  const english = cvHtml(
    {
      ...CV,
      summary: "مهندسة واجهات تكتب صفحات المساعدة.",
      sections: [
        {
          heading: "Experience",
          entries: [
            {
              title: "مطوّرة واجهات",
              org: "استوديو كورفيد.",
              dates: "2019 to 2022",
              bullets: ["قلّصت وقت الإطلاق."],
            },
          ],
        },
      ],
    },
    FONTS,
  );
  assert.match(
    english,
    /<p class="summary"><bdi dir="rtl">مهندسة واجهات تكتب صفحات المساعدة\.<\/bdi><\/p>/,
  );
  assert.match(english, /<span class="org"><bdi dir="rtl">استوديو كورفيد\.<\/bdi><\/span>/);
  assert.match(english, /<li><bdi dir="rtl">قلّصت وقت الإطلاق\.<\/bdi><\/li>/);
  assert.doesNotMatch(cvHtml(CV, FONTS), /<bdi dir="rtl">/);
});

void test("every template prints the same page of words and elements, and changes its look alone", () => {
  const bodies = CV_TEMPLATES.map((template) => {
    const html = cvHtml({ ...CV, template }, FONTS);
    return html.slice(html.indexOf("<body>"));
  });
  assert.equal(new Set(bodies).size, 1);
  const looks = CV_TEMPLATES.map((template) => cvHtml({ ...CV, template }, FONTS));
  assert.equal(new Set(looks).size, CV_TEMPLATES.length);
});

void test("no template places a line away from its order, or draws one as a picture", () => {
  for (const template of CV_TEMPLATES) {
    const html = cvHtml({ ...CV, template }, FONTS);
    assert.doesNotMatch(html, /<table|<img|<svg/);
    assert.doesNotMatch(
      html,
      /position:|float:|columns?:|grid|(?<![-\w])order:|row-reverse|column-reverse|opacity|content:|transform/,
    );
  }
});

void test("a hyphen in the person's name ends no line, so a reader gets the name's words whole", () => {
  const html = cvHtml({ ...CV, name: "Rana Example-Haddad" }, FONTS);
  assert.match(html, /<h1>Rana <span class="whole">Example-Haddad<\/span><\/h1>/);
  assert.match(html, /\.whole \{ white-space: nowrap; \}/);
  // An apostrophe is one letter of a name, however many the page writes it with.
  const quoted = cvHtml({ ...CV, name: "Rana O'Example-D'Haddad" }, FONTS);
  assert.match(quoted, /<h1>Rana <span class="whole">O&#39;Example-D&#39;Haddad<\/span><\/h1>/);
  // A hyphen at a word's edge joins nothing.
  assert.match(cvHtml({ ...CV, name: "Rana -Haddad" }, FONTS), /<h1>Rana -Haddad<\/h1>/);
  // One that may be too wide for a line gets a box, which breaks it only when it is.
  const long = `${"Example-".repeat(8)}Haddad`;
  assert.match(
    cvHtml({ ...CV, name: long }, FONTS),
    new RegExp(`<h1><span class="roomy">${long}</span></h1>`),
  );
});
