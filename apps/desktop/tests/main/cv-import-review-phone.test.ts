// The review of a file from a phone, which shows all that its Save writes (ARCHITECTURE §8). Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { PHONE_FILE, reviewOf } from "../../src/main/cv-import-review.ts";

const FILE = "maya-design.pdf";
const entry = (fields: Partial<ImportProposal["entries"][number]>) => ({
  id: "x",
  type: "project" as const,
  org: "",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  files: [FILE],
  ...fields,
});
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: FILE,
      language: "en",
      name: "Design",
      title: "Web designer",
      summary: "Designs sites for small presses.",
      contact: {
        fullName: "Maya Haddad",
        email: "maya@example.com",
        phone: "+44 7700 900481",
        location: " ",
        links: [
          "https://example.com/maya",
          "https://example.com/Maya ",
          " ",
          "https://maya.example",
        ],
      },
      entryIds: ["corvid", "kit", "degree", "moth"],
    },
  ],
  entries: [
    entry({ id: "corvid", type: "role", org: "Corvid Studio", title: "Engineer" }),
    entry({ id: "kit", org: "Corvid Studio", title: "Handoff kit" }),
    entry({ id: "moth", type: "role", org: "Pale Moth", title: "Designer", startDate: "2021-03" }),
    entry({
      id: "degree",
      type: "education",
      org: "Leeds Arts",
      title: "BA in Design",
      startDate: "2015",
      endDate: "2018",
    }),
  ],
};
const stored = (id: number, fields: Partial<StoredEntry>): StoredEntry => ({
  id,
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
const PROFILE: StoredProfile = {
  fullName: "Maya Haddad",
  headline: null,
  notice: null,
  languages: [],
  email: "old@example.com",
  phone: null,
  location: null,
  links: ["https://maya.example"],
  workAuthorization: [],
  preferences: {},
  updatedAt: "2026-12-01T09:00:00.000Z",
};

void test("a phone's file shows each new contact fact, its links and its summary", () => {
  const review = reviewOf(PROPOSAL, PROFILE, [], PHONE_FILE);
  assert.deepEqual(review.contact, [
    { field: "email", choices: ["old@example.com", "maya@example.com"] },
    { field: "phone", choices: ["+44 7700 900481", ""] },
  ]);
  assert.deepEqual(review.whole?.links, ["https://example.com/maya"]);
  assert.equal(review.cvs[0]?.summary, "Designs sites for small presses.");
  assert.equal(review.unsaid, undefined);
});

void test("a phone's file shows every new job as a row, and the dates of each entry", () => {
  const { groups } = reviewOf(PROPOSAL, undefined, [], PHONE_FILE);
  const rows = groups.flatMap(({ entries }) => entries.map(({ id, from, to }) => [id, from, to]));
  assert.deepEqual(rows, [
    ["corvid", null, null],
    ["kit", null, null],
    ["moth", "2021-03", null],
    ["degree", "2015", "2018"],
  ]);
});

void test("a phone's file whose end is before its start asks the person, as the computer does", () => {
  const entries = [entry({ type: "education", org: "Leeds", startDate: "2018", endDate: "2015" })];
  const [group] = reviewOf({ ...PROPOSAL, entries }, undefined, [], PHONE_FILE).groups;
  assert.equal(group?.entries[0]?.askedEnd, "2015");
});

void test("what My profile holds of a phone's file is named, but for what no CV may show", () => {
  const held = [
    stored(1, { type: "role", org: "Corvid Studio", title: "Engineer" }),
    stored(2, { type: "role", org: "Pale Moth", title: "Designer", useInCvs: false }),
  ];
  const { whole } = reviewOf(PROPOSAL, PROFILE, held, PHONE_FILE);
  assert.deepEqual(whole?.held, [{ org: "Corvid Studio", title: "Engineer" }]);
});

void test("the computer's own files have the review they had", () => {
  const review = reviewOf(PROPOSAL, PROFILE, []);
  assert.deepEqual([review.whole, review.cvs[0]?.summary], [undefined, undefined]);
  assert.deepEqual(
    review.contact.map(({ field }) => field),
    ["email"],
  );
});
