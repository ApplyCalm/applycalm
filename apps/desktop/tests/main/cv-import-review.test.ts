import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { reviewOf } from "../../src/main/cv-import-review.ts";

// Made-up data only (AGENTS.md, rule 8): Maya imports an English and an Arabic design CV.
const EN = "maya-design.pdf";
const AR = "مايا-تصميم.docx";
const contact = (phone: string) => ({
  fullName: "Maya Haddad",
  email: "maya@example.com",
  phone,
  location: null,
  links: [],
});
const entry = (fields: Partial<ImportProposal["entries"][number]>) => ({
  id: "x",
  type: "project" as const,
  org: "",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  files: [EN],
  ...fields,
});
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: EN,
      language: "en",
      name: "Design",
      title: "Web designer",
      summary: "",
      contact: contact("+44 7700 900481"),
      entryIds: [],
    },
    {
      file: AR,
      language: "ar",
      name: "تصميم",
      title: "مصممة ويب",
      summary: "",
      contact: contact("+44 7700 900127"),
      entryIds: [],
    },
  ],
  entries: [
    entry({ id: "corvid", type: "role", org: "Corvid Studio", title: "Frontend engineer" }),
    entry({
      id: "handoff",
      org: "Corvid Studio",
      title: "Design handoff kit",
      bullets: ["Built the kit.", "Shared it."],
      skills: ["Figma", "React"],
      files: [EN, AR],
    }),
    entry({ id: "old", org: "corvid studio ", title: "Pattern library" }),
    entry({ id: "moth", type: "role", org: "Pale Moth Press", title: "Web designer" }),
    entry({ id: "zines", org: "Pale Moth Press", title: "Zine archive", skills: ["archiving"] }),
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
const STORED: readonly StoredEntry[] = [
  stored(1, { type: "role", org: "Corvid Studio", title: "Frontend Engineer", startDate: "2019" }),
  stored(2, { org: "Corvid Studio", title: "Pattern library", skills: ["React", "Archiving"] }),
];
const PROFILE: StoredProfile = {
  fullName: "Maya Haddad",
  headline: null,
  notice: null,
  languages: [],
  email: "maya@example.com",
  phone: null,
  location: null,
  links: [],
  workAuthorization: [],
  preferences: {},
  updatedAt: "2026-12-01T09:00:00.000Z",
};

void test("each file becomes a CV to keep, with the name and title the agent read", () => {
  assert.deepEqual(reviewOf(PROPOSAL, PROFILE, STORED).cvs, [
    { file: EN, language: "en", name: "Design", title: "Web designer" },
    { file: AR, language: "ar", name: "تصميم", title: "مصممة ويب" },
  ]);
});

void test("only a contact fact the files give differently is the person's to choose", () => {
  assert.deepEqual(reviewOf(PROPOSAL, PROFILE, STORED).contact, [
    { field: "phone", choices: ["+44 7700 900481", "+44 7700 900127"] },
  ]);
});

void test("My profile's own value is the first choice when a file gives another", () => {
  const moved = { ...PROFILE, phone: "+44 7700 900999" };
  assert.deepEqual(reviewOf(PROPOSAL, moved, STORED).contact[0]?.choices, [
    "+44 7700 900999",
    "+44 7700 900481",
    "+44 7700 900127",
  ]);
});

void test("entries My profile holds are left out, and new ones sit under their job", () => {
  const { groups } = reviewOf(PROPOSAL, PROFILE, STORED);
  assert.deepEqual(
    groups.map((group) => ({
      org: group.org,
      role: group.role,
      known: group.known,
      entries: group.entries.map((found) => found.id),
    })),
    [
      { org: "Corvid Studio", role: "Frontend Engineer", known: true, entries: ["handoff"] },
      { org: "Pale Moth Press", role: "Web designer", known: false, entries: ["zines"] },
    ],
  );
  // One line for each bullet, as My profile holds an entry, so Edit shows each on its own line.
  assert.equal(groups[0]?.entries[0]?.text, "Built the kit.\nShared it.");
});

void test("new skills are those no entry of My profile names, in any case", () => {
  assert.deepEqual(reviewOf(PROPOSAL, PROFILE, STORED).newSkills, ["Figma"]);
});

void test("with no profile yet, every fact a file gives is kept and nothing is left out", () => {
  const review = reviewOf(PROPOSAL, undefined, []);
  assert.deepEqual(
    review.groups.map((group) => [group.known, group.entries.length]),
    [
      [false, 2],
      [false, 1],
    ],
  );
  assert.deepEqual(review.newSkills, ["Figma", "React", "archiving"]);
});

void test("a new job's own bullets and skills are an entry the person can untick", () => {
  const detailed: ImportProposal = {
    ...PROPOSAL,
    entries: [
      entry({ id: "moth", type: "role", org: "Pale Moth Press", title: "Web designer" }),
      entry({ id: "corvid", type: "role", org: "Corvid Studio", title: "Frontend engineer" }),
    ].map((found) => ({ ...found, bullets: [`Worked at ${found.org}.`], skills: ["Shopify"] })),
  };
  const { groups, newSkills } = reviewOf(detailed, PROFILE, STORED);
  assert.deepEqual(
    groups.map((group) => [group.role, group.entries.map((found) => found.id)]),
    [["Web designer", ["moth"]]],
    "a job My profile holds shows no card",
  );
  assert.equal(groups[0]?.entries[0]?.text, "Worked at Pale Moth Press.");
  assert.deepEqual(newSkills, ["Shopify"]);
});

void test("two jobs at one organisation each get a heading, with their own entries", () => {
  const promoted: ImportProposal = {
    ...PROPOSAL,
    entries: [
      entry({ id: "eng", type: "role", org: "Kestrel Maps", title: "Engineer", startDate: "2019" }),
      entry({ id: "lead", type: "role", org: "Kestrel Maps", title: "Lead", startDate: "2021-06" }),
      entry({ id: "tiles", org: "Kestrel Maps", title: "Map tiles", startDate: "2020" }),
    ].map((found) => (found.id === "eng" ? { ...found, endDate: "2021-05" } : found)),
  };
  const shown = reviewOf(promoted, PROFILE, []).groups.map((group) => ({
    role: group.role,
    from: group.from,
    to: group.to,
    entries: group.entries.map((found) => found.id),
  }));
  assert.deepEqual(shown, [
    { role: "Engineer", from: "2019", to: "2021-05", entries: ["tiles"] },
    { role: "Lead", from: "2021-06", to: null, entries: [] },
  ]);
});

void test("a job taken again years later is new, where My profile holds the old one", () => {
  const old = stored(1, { type: "role", org: "Corvid Studio", title: "Frontend engineer" });
  const held = [{ ...old, startDate: "2016", endDate: "2018" }];
  const again: ImportProposal = {
    ...PROPOSAL,
    entries: [
      entry({ id: "c", type: "role", org: "Corvid Studio", title: "Frontend engineer" }),
    ].map((found) => ({ ...found, startDate: "2024" })),
  };
  assert.deepEqual(
    reviewOf(again, PROFILE, held).groups.map((group) => [group.role, group.from, group.known]),
    [["Frontend engineer", "2024", false]],
  );
});

void test("a job My profile holds shows as My profile holds it, since Save adds to that one", () => {
  const held = [
    stored(1, {
      type: "role",
      org: "Corvid Studio",
      title: "Frontend engineer",
      startDate: "2018",
      endDate: "2020",
    }),
  ];
  const later: ImportProposal = {
    ...PROPOSAL,
    entries: [
      entry({
        id: "c",
        type: "role",
        org: "Corvid Studio",
        title: "Frontend Engineer",
        startDate: "2019",
        endDate: "2021",
      }),
      entry({ id: "kit", org: "Corvid Studio", title: "Design handoff kit" }),
    ],
  };
  assert.deepEqual(
    reviewOf(later, PROFILE, held).groups.map(({ role, from, to, known }) => [
      role,
      from,
      to,
      known,
    ]),
    [["Frontend engineer", "2018", "2020", true]],
  );
});

void test("the review asks for the name only when no file and no profile gives one", () => {
  const unnamed = {
    ...PROPOSAL,
    cvs: PROPOSAL.cvs.map((cv) => ({ ...cv, contact: { ...cv.contact, fullName: " " } })),
  };
  assert.equal(reviewOf(PROPOSAL, PROFILE, STORED).nameMissing, false);
  assert.equal(reviewOf(unnamed, PROFILE, STORED).nameMissing, false);
  assert.equal(reviewOf(PROPOSAL, undefined, []).nameMissing, false);
  assert.equal(reviewOf(unnamed, undefined, []).nameMissing, true);
  assert.equal(reviewOf(unnamed, { ...PROFILE, fullName: "" }, STORED).nameMissing, true);
});
