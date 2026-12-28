// What stays of an agent's proposal for a CV built from a page or from answers (ARCHITECTURE §7,
// step 1): the parts the text itself says. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { onlySaid } from "../../src/main/cv-said.ts";

const WORDS = [
  "Rana Example",
  "Support engineer at Orchard Lane, Mar 2021 to now",
  "- Answered billing questions for 2,000 shops.",
  "Skills: React, Go",
  "rana@example.com · +44 20 7946 0000",
].join("\n");
const ROLE: ProposedEntry = {
  id: "orchard",
  type: "role",
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Answered billing questions for 2,000 shops."],
  skills: ["React", "Go"],
  files: ["people.example.com"],
};
const contact = {
  fullName: "Rana Example",
  email: "rana@example.com",
  phone: "+44 20 7946 0000",
  location: null,
  links: [],
};
const proposal = (entries: readonly ProposedEntry[], cv: object = {}): ImportProposal => ({
  cvs: [
    {
      file: "people.example.com",
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact,
      entryIds: entries.map(({ id }) => id),
      ...cv,
    },
  ],
  entries,
});
type Jobs = Parameters<typeof onlySaid>[1]["jobs"];
const read = (given: ImportProposal, words = WORDS, jobs: Jobs = []) =>
  onlySaid(given, { words, jobs });

void test("what the text says stays as it is, and nothing is named as left out", () => {
  const given = proposal([ROLE]);
  assert.deepEqual(read(given), { proposal: given, unsaid: [], openEnds: {} });
});

void test("a line, a skill, a summary and a contact detail nobody wrote go, and are named", () => {
  const added = { bullets: [...ROLE.bullets, "Led a team of 12."], skills: ["React", "Rust"] };
  const { proposal: kept, unsaid } = read(
    proposal([{ ...ROLE, ...added }], {
      summary: "A seasoned expert.",
      contact: { ...contact, location: "London", links: ["https://evil.example.net"] },
    }),
  );
  assert.deepEqual(kept.entries[0]?.bullets, ROLE.bullets);
  assert.deepEqual(kept.entries[0]?.skills, ["React"]);
  assert.equal(kept.cvs[0]?.summary, "");
  assert.deepEqual(kept.cvs[0]?.contact, contact);
  assert.deepEqual(unsaid.toSorted(), [
    "A seasoned expert.",
    "Led a team of 12.",
    "London",
    "Rust",
  ]);
});

void test("a job at an employer the text never names goes whole, and the CV lists it no more", () => {
  const made: ProposedEntry = { ...ROLE, id: "made", org: "Kestrel Bank" };
  const { proposal: kept, unsaid } = read(proposal([ROLE, made]));
  assert.deepEqual(kept.cvs[0]?.entryIds, ["orchard"]);
  assert.equal(kept.entries.length, 1);
  assert.deepEqual(unsaid, ["Kestrel Bank"]);
});

/** What stays of a start date in a text that says only `words` of any date. */
const dated = (startDate: string, words: string, language = "en") =>
  read(
    proposal([{ ...ROLE, startDate }], { language }),
    `Support engineer at Orchard Lane\n${words}`,
  ).proposal.entries[0]?.startDate;

void test("a date stays as far as the text writes it, in names, numbers and other digits", () => {
  const written: readonly (readonly [string, string])[] = [
    ["2021-03", "Mar 2021 to now"],
    ["2021-03", "March 15, 2021"],
    ["2021-03", "15 March 2021"],
    ["2021-03", "March to June 2021"],
    ["2021-03", "2021 March"],
    ["2021-03", "03/2021"],
    ["2021-03", "2021 / 03"],
    ["2021-03", "03/15/2021"],
    ["2021-03", "15.03.2021"],
    ["2019-05", "مايو ٢٠١٩"],
    ["2021-03", "آذار 2021"],
    ["2021-04", "إبريل 2021"],
    ["2021-08", "غشت 2021"],
    ["2021-07", "جويلية 2021"],
    ["2021-03", "آذار، 2021"],
    ["2021-03", "2021، آذار"],
  ];
  for (const [date, words] of written) assert.equal(dated(date, words), date, words);
  assert.equal(dated("2021-03", "2021"), "2021");
  assert.equal(dated("2018-11", "Mar 2021"), null);
});

void test("a month counts only beside its own year", () => {
  assert.equal(dated("2021-03", "2021 to 2023, then from March 2024"), "2021");
  assert.equal(dated("2019-03", "2019 - March 2021"), "2019");
  assert.equal(dated("2021-05", "2021. I may write more."), "2021");
  assert.equal(dated("2021-03", "2021, marketing"), "2021");
});

const ended = (endDate: string, words: string) => {
  const { proposal: kept, openEnds } = read(
    proposal([{ ...ROLE, startDate: null, endDate }]),
    `Support engineer at Orchard Lane\n${words}`,
  );
  return [kept.entries[0]?.endDate, openEnds["orchard"]];
};

void test("the short end of a range is read, and an end nobody wrote is asked about", () => {
  assert.deepEqual(ended("2021", "2019-21"), ["2021", undefined]);
  assert.deepEqual(ended("2021", "2019–21"), ["2021", undefined]);
  assert.deepEqual(ended("2021", "'19 to '21"), ["2021", undefined]);
  // Never "to now": the person says how it stands.
  assert.deepEqual(ended("2021", "2019 for two years"), ["2021", "2021"]);
  assert.deepEqual(ended("1921", "2019-21"), ["1921", "1921"]);
});

/** Whether `part` stays as a skill in a text that also holds `words`. */
const said = (part: string, words: string) =>
  read(proposal([{ ...ROLE, bullets: [], skills: [part] }]), `${WORDS}\n${words}`).proposal
    .entries[0]?.skills.length === 1;

void test("marks that change what a word means are compared with it", () => {
  const stands: readonly (readonly [string, string])[] = [
    ["C++", "C++, and Go"],
    ["C#", "(C#)"],
    ["$1.5M", "Raised $1.5M."],
    ["40%", "calls fell by ٤٠٪"],
    ["1,500 shops", "for 1,500 shops,"],
  ];
  for (const [part, words] of stands) assert.ok(said(part, words), part);
  const made: readonly (readonly [string, string])[] = [
    ["C#", "C++"],
    ["C", "C++"],
    ["$15M", "$1.5M"],
    ["15%", "1.5%"],
    ["40%", "40 people"],
    ["1,500 shops", "15,00 shops"],
  ];
  for (const [part, words] of made) assert.ok(!said(part, words), part);
});

/** The email and the phone number that stay of those two. */
const reached = (email: string, phone: string) => {
  const kept = read(proposal([ROLE], { contact: { ...contact, email, phone } }));
  return [kept.proposal.cvs[0]?.contact.email, kept.proposal.cvs[0]?.contact.phone];
};

void test("an email and a phone number are taken only as they are written", () => {
  assert.deepEqual(reached("Rana@example.com", "+442079460000"), [
    "Rana@example.com",
    "+442079460000",
  ]);
  assert.deepEqual(reached("ra.na@example.com", "+44 20 7946 000"), [null, null]);
  assert.deepEqual(reached("ana@example.com", "20 7946 0000"), [null, null]);
});

void test("the name of a job the person has counts as said in an answer about it", () => {
  const led: ProposedEntry = {
    ...ROLE,
    type: "achievement",
    org: "Harbor Books",
    title: "led four people",
    startDate: null,
    bullets: ["led four people"],
    skills: [],
  };
  const words = "I led four people there";
  const shop = { org: "Harbor Books", title: "Clerk", startDate: "2018", endDate: "2020" };
  assert.equal(read(proposal([led]), words, [shop]).proposal.entries[0]?.org, led.org);
  assert.equal(read(proposal([led]), words).proposal.entries[0]?.org, "");
});

void test("the dates of a job the person has, copied as told, are no omission and no question", () => {
  const job = { org: "Harbor Books", title: "Clerk", startDate: "2018-04", endDate: "2020" };
  const more = { ...ROLE, ...job, bullets: ["led four people"], skills: [] };
  const { proposal: kept, unsaid, openEnds } = read(proposal([more]), "I led four people", [job]);
  assert.deepEqual([kept.entries[0]?.startDate, kept.entries[0]?.endDate], ["2018-04", "2020"]);
  assert.deepEqual(openEnds, {});
  assert.ok(!unsaid.includes("2018-04"));
  // Other dates are the agent's own.
  const other = read(proposal([{ ...more, startDate: "2015" }]), "I led four people", [job]);
  assert.ok(other.unsaid.includes("2015"));
});

/** Whether a text that writes a phone number as `written` says the one the agent gave. */
const dials = (written: string, phone: string) =>
  read(proposal([ROLE], { contact: { ...contact, phone } }), `${WORDS}\n${written}`).proposal.cvs[0]
    ?.contact.phone === phone;

void test("a phone number counts by its digits, however the text writes it", () => {
  const mark = String.fromCodePoint(0x200e);
  for (const [written, phone] of [
    ["(+20) 100 123 4567", "+20 100 123 4567"],
    ["+20 100 123 4567", "(+20) 100 123 4567"],
    ["0100 123 4567 / 0111 222 3333", "0111 222 3333"],
    ["0100 123 4567 / 0111 222 3333", "0100 123 4567"],
    ["030/1234 5678", "030 12345678"],
    [`${mark}+20 ${mark}100 123 4567`, "+20 100 123 4567"],
  ] as const)
    assert.ok(dials(written, phone), written);
  assert.ok(!dials("0100 123 4567 / 0111 222 3333", "0100 123 4568"));
});
