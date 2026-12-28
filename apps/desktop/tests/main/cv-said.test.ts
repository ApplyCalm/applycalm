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
const read = (given: ImportProposal, words = WORDS, known: readonly string[] = []) =>
  onlySaid(given, { words, known });

void test("what the text says stays as it is, and nothing is named as left out", () => {
  const given = proposal([ROLE]);
  assert.deepEqual(read(given), { proposal: given, unsaid: [] });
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

/** What stays of a start date in a text that also holds `words`. */
const dated = (startDate: string, words: string) =>
  read(proposal([{ ...ROLE, startDate }]), `${WORDS}\n${words}`).proposal.entries[0]?.startDate;

void test("a date stays as far as the text writes it, in names, numbers and other digits", () => {
  assert.equal(dated("2021-03", ""), "2021-03");
  assert.equal(dated("2021-07", ""), "2021", "no month but March is written");
  assert.equal(dated("2018-11", ""), null);
  assert.equal(dated("2018-11", "11/2018"), "2018-11");
  assert.equal(dated("2018-11", "2018"), "2018");
  assert.equal(dated("2019-05", "مايو ٢٠١٩"), "2019-05");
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
  assert.equal(read(proposal([led]), words, ["Harbor Books"]).proposal.entries[0]?.org, led.org);
  assert.equal(read(proposal([led]), words).proposal.entries[0]?.org, "");
});
