// The tailored CV's card and its printed form (ARCHITECTURE §7, step 3), from the CV as the profile
// holds it now and the changes a tailoring turn kept. Claude chose these while the owner was away.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredCv } from "@applycalm/core/cvs";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import type { BoundPatch, Patch } from "@applycalm/resume-engine/patches";
import type { CvWords } from "../../src/main/cv-printable.ts";
import { type CvSource, tailoredCard, tailoredPrint } from "../../src/main/cv-tailored.ts";

// Made-up data only (AGENTS.md, rule 8).
const PROFILE: StoredProfile = {
  fullName: "Maya Haddad",
  headline: "Frontend engineer",
  notice: null,
  languages: [],
  email: "maya@example.com",
  phone: null,
  location: null,
  links: [],
  workAuthorization: [],
  preferences: {},
  updatedAt: "2026-12-03T09:00:00.000Z",
};
const LUMEN: StoredEntry = {
  id: 1,
  type: "role",
  org: "Lumen Atlas",
  title: "Senior frontend engineer",
  startDate: "2022-03",
  endDate: null,
  bullets: ["Leads the web team."],
  skills: ["React"],
  useInCvs: true,
  roleId: null,
};
const CHARTS: StoredEntry = {
  ...LUMEN,
  id: 3,
  type: "project",
  title: "Charting library",
  bullets: ["Built the charts behind the dashboard."],
  skills: ["TypeScript", "React"],
  roleId: 1,
};
const cv = (entryIds: number[], summary = "Seven years of web apps."): StoredCv => ({
  id: 1,
  name: "Frontend",
  language: "en",
  title: "Senior frontend engineer",
  summary,
  entryIds,
  skillOrder: [],
  template: "classic",
  lastUsedAt: null,
  updatedAt: "2026-12-03T09:00:00.000Z",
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
const SOURCE: CvSource = {
  cv: cv([1, 3]),
  profile: PROFILE,
  entries: [LUMEN, CHARTS],
  words: WORDS,
};

const SUMMARY = "Seven years of web apps, four on the charts of a map dashboard.";
const BULLET = "Built the dashboard's charts in TypeScript.";
const PATCHES: readonly Patch[] = [
  { kind: "replace_summary", text: SUMMARY, cites: [1] },
  { kind: "rewrite_bullet", entry: 3, bullet: 0, text: BULLET, cites: [3] },
  { kind: "reorder_skills", skills: ["TypeScript", "React"], cites: [3] },
];
const LUMEN_NAME = "Lumen Atlas · Senior frontend engineer";
const CHARTS_NAME = "Lumen Atlas · Charting library";

void test("the card shows the CV as it prints, each change on the line it rewrites, with the entries it draws on", () => {
  assert.deepEqual(tailoredCard(SOURCE, PATCHES), {
    language: "en",
    name: "Maya Haddad",
    headline: "Senior frontend engineer",
    sections: [
      {
        heading: "Summary",
        lines: [
          {
            text: SUMMARY,
            was: "Seven years of web apps.",
            change: { index: 0, kind: "rewritten", sources: [LUMEN_NAME] },
          },
        ],
      },
      {
        heading: "Skills",
        lines: [
          {
            text: "TypeScript · React",
            was: "React · TypeScript",
            change: { index: 2, kind: "rewritten", sources: [CHARTS_NAME] },
          },
        ],
      },
      {
        heading: "Lumen Atlas · Senior frontend engineer · 2022 to now",
        lines: [
          { text: "Leads the web team." },
          {
            text: BULLET,
            was: "Built the charts behind the dashboard.",
            change: { index: 1, kind: "rewritten", sources: [CHARTS_NAME] },
          },
        ],
      },
    ],
  });
});

void test("a summary the CV did not have is added, with no line before it", () => {
  const card = tailoredCard({ ...SOURCE, cv: cv([1, 3], "") }, PATCHES.slice(0, 1));
  assert.deepEqual(card.sections[0], {
    heading: "Summary",
    lines: [{ text: SUMMARY, change: { index: 0, kind: "added", sources: [LUMEN_NAME] } }],
  });
});

const ADDED = "Drew the dashboard's charts for 40 teams.";
const BULLETS: readonly Patch[] = [
  { kind: "remove_bullet", entry: 1, bullet: 0, cites: [1] },
  { kind: "add_bullet", entry: 3, before: 0, text: ADDED, cites: [3, 1] },
];
const jobLines = (card: ReturnType<typeof tailoredCard>) =>
  card.sections.find((section) => section.heading.startsWith("Lumen Atlas"))?.lines;

void test("an added line shows where it lands and a removed line stays in its place, each marked", () => {
  assert.deepEqual(jobLines(tailoredCard(SOURCE, BULLETS)), [
    { text: "Leads the web team.", change: { index: 0, kind: "removed", sources: [LUMEN_NAME] } },
    { text: ADDED, change: { index: 1, kind: "added", sources: [CHARTS_NAME, LUMEN_NAME] } },
    { text: "Built the charts behind the dashboard." },
  ]);
});

const bullets = (kept: readonly number[]) =>
  tailoredPrint(SOURCE, BULLETS, kept).sections[0]?.entries[0]?.bullets;

void test("the printed CV has the added line and not the removed one, when the person kept both", () => {
  assert.deepEqual(bullets([0, 1]), [ADDED, "Built the charts behind the dashboard."]);
  assert.deepEqual(bullets([0]), ["Built the charts behind the dashboard."]);
  assert.deepEqual(bullets([1]), [
    "Leads the web team.",
    ADDED,
    "Built the charts behind the dashboard.",
  ]);
});

void test("a project whose every line is removed prints nothing under its job, and not its name", () => {
  const emptied: readonly Patch[] = [{ kind: "remove_bullet", entry: 3, bullet: 0, cites: [3] }];
  assert.deepEqual(tailoredPrint(SOURCE, emptied, [0]).sections[0]?.entries[0]?.bullets, [
    "Leads the web team.",
  ]);
  // Dropped, the change leaves the project as it prints, and the card keeps its line, struck.
  assert.deepEqual(tailoredPrint(SOURCE, emptied, []).sections[0]?.entries[0]?.bullets, [
    "Leads the web team.",
    "Built the charts behind the dashboard.",
  ]);
  assert.deepEqual(jobLines(tailoredCard(SOURCE, emptied)), [
    { text: "Leads the web team." },
    {
      text: "Built the charts behind the dashboard.",
      change: { index: 0, kind: "removed", sources: [CHARTS_NAME] },
    },
  ]);
  // A project with no line of its own still prints its name, as it does untailored.
  const bare = { ...SOURCE, entries: [LUMEN, { ...CHARTS, bullets: [] }] };
  assert.deepEqual(tailoredPrint(bare, [], []).sections[0]?.entries[0]?.bullets, [
    "Leads the web team.",
    "Charting library",
  ]);
});

void test("a project with no line of its own keeps its name above a line added to it, kept or dropped", () => {
  const bare = { ...SOURCE, entries: [LUMEN, { ...CHARTS, bullets: [] }] };
  const first: readonly Patch[] = [
    { kind: "add_bullet", entry: 3, before: 0, text: ADDED, cites: [3] },
  ];
  assert.deepEqual(jobLines(tailoredCard(bare, first)), [
    { text: "Leads the web team." },
    { text: "Charting library" },
    { text: ADDED, change: { index: 0, kind: "added", sources: [CHARTS_NAME] } },
  ]);
  const printed = (kept: readonly number[]) =>
    tailoredPrint(bare, first, kept).sections[0]?.entries[0]?.bullets;
  assert.deepEqual(printed([0]), ["Leads the web team.", "Charting library", ADDED]);
  assert.deepEqual(printed([]), ["Leads the web team.", "Charting library"]);
});

void test("a project's name is never taken for a line of the CV, whatever the name is", () => {
  // The names a line's stand-in has had while the CV is laid out (council of `tailor-bullets`).
  for (const title of ["\u00001:0", "\u00000", "\u00001"]) {
    const named = { ...SOURCE, entries: [LUMEN, { ...CHARTS, title, bullets: [] }] };
    const removal: readonly Patch[] = [{ kind: "remove_bullet", entry: 1, bullet: 0, cites: [1] }];
    assert.deepEqual(jobLines(tailoredCard(named, removal)), [
      { text: "Leads the web team.", change: { index: 0, kind: "removed", sources: [LUMEN_NAME] } },
      { text: title },
    ]);
    assert.deepEqual(tailoredPrint(named, removal, [0]).sections[0]?.entries[0]?.bullets, [title]);
  }
});

void test("a job whose every line is removed prints with its title and dates only", () => {
  const alone = { ...SOURCE, cv: cv([1]), entries: [LUMEN] };
  const emptied: readonly Patch[] = [{ kind: "remove_bullet", entry: 1, bullet: 0, cites: [1] }];
  assert.deepEqual(tailoredPrint(alone, emptied, [0]).sections[0]?.entries, [
    { title: "Senior frontend engineer", org: "Lumen Atlas", dates: "2022 to now", bullets: [] },
  ]);
});

void test("a change that no longer fits the CV, as after its entry left the profile, shows nowhere", () => {
  const card = tailoredCard({ ...SOURCE, cv: cv([1]), entries: [LUMEN] }, PATCHES);
  const changed = card.sections.flatMap((section) =>
    section.lines.flatMap((line) => (line.change === undefined ? [] : [line.change.index])),
  );
  assert.deepEqual(changed, [0]);
});

void test("the printed CV takes the changes the person kept, and no other", () => {
  const printed = tailoredPrint(SOURCE, PATCHES, [1, 2]);
  assert.equal(printed.summary, "Seven years of web apps.");
  assert.deepEqual(printed.skills, ["TypeScript", "React"]);
  assert.deepEqual(printed.sections[0]?.entries[0]?.bullets, ["Leads the web team.", BULLET]);
});

void test("a kept change that no longer fits the CV is refused, and nothing prints", () => {
  const gone = { ...SOURCE, cv: cv([1]), entries: [LUMEN] };
  assert.throws(() => tailoredPrint(gone, PATCHES, [0, 1]), /change 1/);
});

// Each change holds the words of its line, as the tailoring turn keeps it (job-tailor.ts).
const TEAM = ["Leads the web team.", "Hired four engineers.", "Runs the weekly release."];
const BOUND: readonly BoundPatch[] = [
  {
    kind: "rewrite_bullet",
    entry: 1,
    bullet: 0,
    text: "Leads the web team of six.",
    cites: [1],
    line: "Leads the web team.",
    copies: 1,
  },
  {
    kind: "remove_bullet",
    entry: 1,
    bullet: 1,
    cites: [1],
    line: "Hired four engineers.",
    copies: 1,
  },
  { kind: "add_bullet", entry: 1, before: 3, text: "Speaks at meetups.", cites: [1], line: null },
];
const team = (lines: readonly string[]): CvSource => ({
  ...SOURCE,
  cv: cv([1]),
  entries: [{ ...LUMEN, bullets: [...lines] }],
});
const changedOn = (source: CvSource) =>
  tailoredCard(source, BOUND).sections.flatMap((section) =>
    section.lines.flatMap((line) => (line.change === undefined ? [] : [line.change.index])),
  );
/** The CV after the person rewrote the second line in My profile, which a change removes. */
const EDITED = team(["Leads the web team.", "Hired five engineers.", "Runs the weekly release."]);

void test("a change whose line the person edited leaves the card, and the rest keep their places", () => {
  assert.deepEqual(changedOn(team(TEAM)), [0, 1, 2]);
  assert.deepEqual(changedOn(EDITED), [0, 2]);
});

void test("the CV prints with the changes that stay, and a kept one whose line was edited is refused", () => {
  const printed = tailoredPrint(EDITED, BOUND, [0, 2]);
  assert.deepEqual(printed.sections[0]?.entries[0]?.bullets, [
    "Leads the web team of six.",
    "Hired five engineers.",
    "Runs the weekly release.",
    "Speaks at meetups.",
  ]);
  assert.throws(() => tailoredPrint(EDITED, BOUND, [0, 1, 2]), /change 1/);
});

void test("a change stays off the card once its entry holds a second line with its words", () => {
  assert.deepEqual(changedOn(team([...TEAM, "Hired four engineers."])), [0]);
});

void test("a line the person added above moves every change of the entry off its line, and none stays", () => {
  assert.deepEqual(changedOn(team(["Joined in 2022.", ...TEAM])), []);
});
