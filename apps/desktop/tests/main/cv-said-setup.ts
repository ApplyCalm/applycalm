// What the tests of a CV built from a page or from answers read it from (cv-said.test.ts,
// cv-years.test.ts). Made-up data only (AGENTS.md, rule 8).
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { onlySaid } from "../../src/main/cv-said.ts";

export const WORDS = [
  "Rana Example",
  "Support engineer at Orchard Lane, Mar 2021 to now",
  "- Answered billing questions for 2,000 shops.",
  "Skills: React, Go",
  "rana@example.com · +44 20 7946 0000",
].join("\n");
export const ROLE: ProposedEntry = {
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
export const contact = {
  fullName: "Rana Example",
  email: "rana@example.com",
  phone: "+44 20 7946 0000",
  location: null,
  links: [],
};
export const proposal = (entries: readonly ProposedEntry[], cv: object = {}): ImportProposal => ({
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
export const read = (given: ImportProposal, words = WORDS, jobs: Jobs = []) =>
  onlySaid(given, { words, jobs });
