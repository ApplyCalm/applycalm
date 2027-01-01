import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredCv } from "@applycalm/core/cvs";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import sheets from "../../locales/cv-sheet.json" with { type: "json" };
import { cvWords, type CvWords, printableCv } from "../../src/main/cv-printable.ts";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { parsePrintableCv } from "../../src/shared/cv-sheet.ts";
import { ENTRY_TEXT_MAX } from "@applycalm/core/profile-inputs";

// Made-up data only (AGENTS.md, rule 8): Maya's profile and one of her CVs.
const PROFILE: StoredProfile = {
  fullName: "Maya Haddad",
  headline: "Frontend engineer",
  notice: null,
  languages: [],
  email: "maya@example.com",
  phone: "+44 7700 900481",
  location: null,
  links: ["https://example.com/maya"],
  workAuthorization: [],
  preferences: {},
  updatedAt: "2026-12-02T09:00:00.000Z",
};

const entry = (fields: Partial<StoredEntry> & Pick<StoredEntry, "id">): StoredEntry => ({
  type: "project",
  org: "",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
  ...fields,
});

const LUMEN = entry({
  id: 1,
  type: "role",
  org: "Lumen Atlas",
  title: "Senior frontend engineer",
  startDate: "2022-03",
  bullets: ["Leads the web team."],
  skills: ["React"],
});
const CORVID = entry({
  id: 2,
  type: "role",
  org: "Corvid Studio",
  title: "Frontend engineer",
  startDate: "2019",
  endDate: "2022",
});
const CHARTS = entry({
  id: 3,
  org: "Lumen Atlas",
  title: "Charting library",
  bullets: ["Built the charts behind the dashboard."],
  skills: ["TypeScript", "React"],
  roleId: 1,
});
const KIT = entry({
  id: 4,
  type: "achievement",
  org: "Corvid Studio",
  title: "Shared kit",
  roleId: 2,
});
const DEGREE = entry({
  id: 5,
  type: "education",
  org: "University of Leeds",
  title: "BSc Computer Science",
  startDate: "2015",
  endDate: "2018",
});
const AWS = entry({
  id: 6,
  type: "certification",
  org: "Example Cloud",
  title: "Cloud practitioner",
  startDate: "2021-06",
});
const TALK = entry({
  id: 7,
  org: "Frontend North",
  title: "Conference talk",
  bullets: ["Spoke on charts."],
});
const ENTRIES = [LUMEN, CORVID, CHARTS, KIT, DEGREE, AWS, TALK];

const cv = (entryIds: number[]): StoredCv => ({
  id: 1,
  name: "Frontend",
  language: "en",
  title: "Senior frontend engineer",
  summary: "Seven years of web apps.",
  entryIds,
  skillOrder: [],
  template: "classic",
  lastUsedAt: null,
  updatedAt: "2026-12-02T09:00:00.000Z",
});

const WORDS: CvWords = {
  summary: "Summary",
  experience: "Experience",
  education: "Education",
  certifications: "Certifications",
  otherEntries: "Other experience",
  skills: "Skills",
  years: (from, to) => `${from} to ${to}`,
  toNow: (from) => `${from} to now`,
};

void test("a CV prints each job with its own lines and then its entries' lines, in the CV's order", () => {
  const printed = printableCv(cv([3, 1, 4, 5, 6, 7]), PROFILE, ENTRIES, WORDS);
  assert.deepEqual(printed.sections, [
    {
      heading: "Experience",
      entries: [
        {
          title: "Senior frontend engineer",
          org: "Lumen Atlas",
          dates: "2022 to now",
          bullets: ["Leads the web team.", "Built the charts behind the dashboard."],
        },
        // The CV does not list Corvid's own lines, so its job shows its kit only, by name.
        {
          title: "Frontend engineer",
          org: "Corvid Studio",
          dates: "2019 to 2022",
          bullets: ["Shared kit"],
        },
      ],
    },
    {
      heading: "Education",
      entries: [
        {
          title: "BSc Computer Science",
          org: "University of Leeds",
          dates: "2015 to 2018",
          bullets: [],
        },
      ],
    },
    {
      heading: "Certifications",
      entries: [{ title: "Cloud practitioner", org: "Example Cloud", dates: "2021", bullets: [] }],
    },
    {
      heading: "Other experience",
      entries: [
        {
          title: "Conference talk",
          org: "Frontend North",
          dates: "",
          bullets: ["Spoke on charts."],
        },
      ],
    },
  ]);
});

void test("a CV prints its skills in the order the person gave them", () => {
  const ordered = { ...cv([1, 3]), skillOrder: ["TypeScript", "React"] };
  assert.deepEqual(printableCv(ordered, PROFILE, ENTRIES, WORDS).skills, ["TypeScript", "React"]);
});

void test("a CV prints the person's name and contact facts, its own title and summary, and its entries' skills once", () => {
  const printed = printableCv(cv([1, 3]), PROFILE, ENTRIES, WORDS);
  assert.deepEqual(
    {
      language: printed.language,
      direction: printed.direction,
      name: printed.name,
      title: printed.title,
      contact: printed.contact,
      summary: printed.summary,
      skillsHeading: printed.skillsHeading,
      skills: printed.skills,
    },
    {
      language: "en",
      direction: "ltr",
      name: "Maya Haddad",
      title: "Senior frontend engineer",
      contact: ["maya@example.com", "+44 7700 900481", "https://example.com/maya"],
      summary: "Seven years of web apps.",
      skillsHeading: "Skills",
      skills: ["React", "TypeScript"],
    },
  );
});

void test("what adds only skills to a job prints them and no line", () => {
  const tools = entry({
    id: 9,
    type: "achievement",
    org: LUMEN.org,
    title: LUMEN.title,
    skills: ["Figma"],
    roleId: LUMEN.id,
  });
  const printed = printableCv(cv([1, 9]), PROFILE, [...ENTRIES, tools], WORDS);
  assert.deepEqual(printed.sections[0]?.entries[0]?.bullets, LUMEN.bullets);
  assert.ok(printed.skills.includes("Figma"));
});

void test("an Arabic CV prints right to left, and a section with no entry is left out", () => {
  const printed = printableCv({ ...cv([5]), language: "ar" }, PROFILE, ENTRIES, WORDS);
  assert.equal(printed.direction, "rtl");
  assert.deepEqual(
    printed.sections.map((section) => section.heading),
    ["Education"],
  );
});

void test("a CV prints in its own language and its direction, also where an AI named it in words", () => {
  const printed = ["fa", "ar_EG", "Arabic", "de", "Klingon, spoken"].map((language) => {
    const { direction, language: said } = printableCv(
      { ...cv([5]), language },
      PROFILE,
      ENTRIES,
      WORDS,
    );
    return [said, direction];
  });
  assert.deepEqual(printed, [
    ["fa", "rtl"],
    ["ar-EG", "rtl"],
    ["ar", "rtl"],
    ["de", "ltr"],
    ["Klingon, spoken", "ltr"],
  ]);
});

void test("a CV that lists an entry the profile no longer holds fails, naming it", () => {
  assert.throws(() => printableCv(cv([1, 99]), PROFILE, ENTRIES, WORDS), /99/);
});

void test("a CV's words are in its own language, and English's for a language with none", async () => {
  const messages = await startMainI18n("en");
  const arabic = cvWords(messages, "ar");
  assert.deepEqual(
    [arabic.experience, arabic.skills, arabic.years("2019", "2022"), arabic.toNow("2022")],
    ["الخبرة", "المهارات", "2019 إلى 2022", "2022 حتى الآن"],
  );
  assert.equal(cvWords(messages, "Arabic").experience, arabic.experience);
  const read = [
    ["fr-CA", "Expérience professionnelle", "2019 à 2022", "2022 à aujourd’hui"],
    ["pt_BR", "Experiência profissional", "2019 a 2022", "2022 até o momento"],
    ["pt-BR", "Experiência profissional", "2019 a 2022", "2022 até o momento"],
    ["pt-PT", "Experiência profissional", "2019 a 2022", "2022 até ao presente"],
    ["nb-NO", "Arbeidserfaring", "2019 til 2022", "2022 til nå"],
    ["sr", "Радно искуство", "од 2019 до 2022", "од 2022 до данас"],
    ["sr-Latn-RS", "Radno iskustvo", "od 2019 do 2022", "od 2022 do danas"],
    ["ja", "職歴", "2019年から2022年", "2022年から現在"],
    ["zh-CN", "工作经历", "2019年至2022年", "2022年至今"],
    ["zh-TW", "工作經歷", "2019年至2022年", "2022年至今"],
    ["Chinese (Traditional)", "工作經歷", "2019年至2022年", "2022年至今"],
    ["eu", "Experience", "2019 to 2022", "2022 to now"],
    ["Basque or English", "Experience", "2019 to 2022", "2022 to now"],
  ];
  for (const [language = "", ...expected] of read) {
    const words = cvWords(messages, language);
    const said = [words.experience, words.years("2019", "2022"), words.toNow("2022")];
    assert.deepEqual(said, expected, language);
  }
});

void test("Norwegian CVs use the chosen written form", async () => {
  const messages = await startMainI18n("en");
  const words = (tag: string) => {
    const sheet = cvWords(messages, tag);
    return [
      sheet.summary,
      sheet.certifications,
      sheet.otherEntries,
      sheet.skills,
      sheet.toNow("2022"),
    ];
  };
  assert.deepEqual(words("nb"), [
    "Sammendrag",
    "Sertifiseringer",
    "Annen erfaring",
    "Ferdigheter",
    "2022 til nå",
  ]);
  assert.deepEqual(words("no"), words("nb"));
  assert.deepEqual(words("nn-NO"), [
    "Samandrag",
    "Sertifiseringar",
    "Anna erfaring",
    "Ferdigheiter",
    "2022 til no",
  ]);
});

// A script Unicode names by the letters it writes with. Some engines give Urdu's as Aran.
const LETTERS = new Map([
  ["Jpan", "Han"],
  ["Hans", "Han"],
  ["Hant", "Han"],
  ["Kore", "Hang"],
  ["Aran", "Arab"],
]);

void test("a CV in each language of the table has all its words, in that language's letters", async () => {
  const messages = await startMainI18n("en");
  const english = cvWords(messages, "en");
  const languages = Object.keys(sheets);
  assert.equal(languages.length, 38);
  for (const language of languages) {
    const { years, toNow, ...headings } = cvWords(messages, language);
    const said = Object.values(headings);
    assert.equal(new Set(said).size, said.length, `${language} says two headings alike`);
    assert.notEqual(headings.experience, english.experience, language);
    for (const line of [years("2019", "2022"), toNow("2022")]) assert.doesNotMatch(line, /[{}]/);
    assert.match(years("2019", "2022"), /2019.*2022/, language);
    const { script = "" } = new Intl.Locale(language).maximize();
    const written = new RegExp(`\\p{Script=${LETTERS.get(script) ?? script}}`, "u");
    // Japanese writes some headings in kana alone.
    const plain = said.filter((one) => !written.test(one) && !/^\p{Script=Kana}/u.test(one));
    assert.deepEqual(plain, [], language);
  }
});

void test("the CVs page reads a CV with any line and any links the profile's forms save", () => {
  // The longest line one entry's form takes, and as many short lines as fit in it, in one job.
  const long = entry({ id: 30, title: "Atlas", roleId: 1, bullets: ["a".repeat(ENTRY_TEXT_MAX)] });
  const many = entry({
    id: 31,
    title: "Tiles",
    roleId: 1,
    bullets: "a\n"
      .repeat(ENTRY_TEXT_MAX / 2)
      .trim()
      .split("\n"),
  });
  const profile = {
    ...PROFILE,
    location: "Leeds",
    links: Array.from({ length: 50 }, (_, at) => `https://example.com/${at}`),
  };
  const printable = printableCv(cv([1, 30, 31]), profile, [LUMEN, long, many], WORDS);
  assert.deepEqual(parsePrintableCv(printable), printable);
});

const templateFor = (template: string) =>
  printableCv({ ...cv([1]), template }, PROFILE, ENTRIES, WORDS).template;

void test("a CV prints in the template it keeps, and in Classic when it names none the app has", () => {
  assert.deepEqual(["compact", "modern", "clean-classic", "classic", ""].map(templateFor), [
    "compact",
    "modern",
    "clean-classic",
    "clean-classic",
    "clean-classic",
  ]);
});
