import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import {
  editedEntry,
  entryToSave,
  profileView,
  roleEntry,
  storedProfile,
  workEntry,
} from "../../src/main/profile-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const SAVED: StoredProfile = {
  fullName: "Rana Example",
  headline: null,
  notice: "One month",
  languages: ["Arabic, native"],
  email: "rana@example.com",
  phone: null,
  location: null,
  links: [],
  workAuthorization: ["Can work in Egypt without a visa"],
  preferences: { remote: "yes" },
  updatedAt: "2026-12-02T09:30:00.000Z",
};
const blank = {
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};
const ORCHARD: StoredEntry = {
  ...blank,
  id: 1,
  type: "role",
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2023-04",
};
const KESTREL: StoredEntry = {
  ...blank,
  id: 2,
  type: "role",
  org: "Kestrel Maps",
  title: "Intern",
  startDate: "2021",
  endDate: "2022",
};
const PAGES: StoredEntry = {
  ...blank,
  id: 3,
  type: "project",
  org: "Orchard Lane",
  title: "Help pages",
  bullets: ["Wrote the help pages for the billing page.", "Cut the tickets about refunds."],
  skills: ["Writing"],
  roleId: 1,
};
const PRIZE: StoredEntry = {
  ...blank,
  id: 4,
  type: "achievement",
  org: "Orchard Lane",
  title: "Support person of the year",
  skills: ["Writing", "SQL"],
  useInCvs: false,
  roleId: 1,
};
const STUDY: StoredEntry = {
  ...blank,
  id: 5,
  type: "education",
  org: "Example University",
  title: "BSc Computer Science",
  startDate: "2017",
  endDate: "2021",
};
/** The same company again, after a promotion, with no entries of its own yet. */
const SENIOR: StoredEntry = {
  ...ORCHARD,
  id: 6,
  title: "Senior support engineer",
  startDate: "2025",
};

void test("before anything is saved, the profile is empty", () => {
  assert.deepEqual(profileView(undefined, []), { jobs: [], studies: [], skills: [] });
});

void test("each job holds the entries saved under it, in the order they were added", () => {
  const view = profileView(SAVED, [SENIOR, ORCHARD, KESTREL, STUDY, PAGES, PRIZE]);
  assert.deepEqual(view.jobs, [
    {
      id: "6",
      company: "Orchard Lane",
      role: "Senior support engineer",
      from: 2025,
      entries: [],
    },
    {
      id: "1",
      company: "Orchard Lane",
      role: "Support engineer",
      from: 2023,
      entries: [
        {
          id: "3",
          name: "Help pages",
          text: "Wrote the help pages for the billing page.\nCut the tickets about refunds.",
          skills: ["Writing"],
          useInCvs: true,
        },
        {
          id: "4",
          name: "Support person of the year",
          text: "",
          skills: ["Writing", "SQL"],
          useInCvs: false,
        },
      ],
    },
    { id: "2", company: "Kestrel Maps", role: "Intern", from: 2021, to: 2022, entries: [] },
  ]);
  assert.deepEqual(view.studies, [
    { what: "BSc Computer Science", where: "Example University", from: 2017, to: 2021 },
  ]);
  assert.deepEqual(view.skills, ["Writing", "SQL"]);
});

void test("the contact facts leave out each fact the person did not give", () => {
  assert.deepEqual(profileView(SAVED, []).contact, {
    name: "Rana Example",
    email: "rana@example.com",
    notice: "One month",
    links: [],
    rightToWork: ["Can work in Egypt without a visa"],
    languages: ["Arabic, native"],
  });
});

void test("saving the contact facts keeps an empty fact as none, and the preferences", () => {
  const input = {
    name: "Rana Example",
    headline: "",
    email: "rana@example.com",
    phone: "",
    place: "Cairo",
    notice: "",
    links: ["example.com/rana"],
    rightToWork: [],
    languages: ["Arabic, native"],
  };
  assert.deepEqual(storedProfile(input, SAVED), {
    fullName: "Rana Example",
    headline: null,
    notice: null,
    languages: ["Arabic, native"],
    email: "rana@example.com",
    phone: null,
    location: "Cairo",
    links: ["example.com/rana"],
    workAuthorization: [],
    preferences: { remote: "yes" },
  });
  assert.deepEqual(storedProfile(input, undefined).preferences, {});
});

void test("a new job is a role row, and one held now has no end", () => {
  const job = { company: "Orchard Lane", role: "Support engineer", from: "2023", to: null };
  assert.deepEqual(roleEntry(job), {
    ...blank,
    type: "role",
    org: "Orchard Lane",
    title: "Support engineer",
    startDate: "2023",
  });
  assert.equal(roleEntry({ ...job, to: "2025" }).endDate, "2025");
});

void test("an entry is a project row under its job, each line of its text a bullet", () => {
  const input = {
    jobId: "1",
    entryId: null,
    name: "Help pages",
    text: "Wrote the help pages.\n\n  \nCut the tickets about refunds.",
    skills: ["Writing"],
    useInCvs: false,
  };
  assert.deepEqual(workEntry(input, ORCHARD), {
    ...blank,
    type: "project",
    org: "Orchard Lane",
    title: "Help pages",
    bullets: ["Wrote the help pages.", "Cut the tickets about refunds."],
    skills: ["Writing"],
    useInCvs: false,
    roleId: 1,
  });
  assert.deepEqual(workEntry({ ...input, text: "" }, ORCHARD).bullets, []);
});

void test("an edited entry keeps its kind, its company and its dates", () => {
  const input = {
    jobId: "1",
    entryId: "4",
    name: "Support person of 2025",
    text: "Chosen by the support team.",
    skills: ["Writing"],
    useInCvs: true,
  };
  const { id: _id, ...prize } = PRIZE;
  assert.deepEqual(editedEntry(input, PRIZE), {
    ...prize,
    title: "Support person of 2025",
    bullets: ["Chosen by the support team."],
    skills: ["Writing"],
    useInCvs: true,
  });
});

void test("saving an entry's text unchanged keeps its bullets as they were", () => {
  const shown = profileView(SAVED, [ORCHARD, PAGES]).jobs[0]?.entries[0];
  assert.ok(shown !== undefined);
  const input = { jobId: "1", entryId: "3", ...shown };
  assert.deepEqual(editedEntry(input, PAGES).bullets, PAGES.bullets);
});

void test("an entry saved before, with a line break or a blank bullet, keeps them when unchanged", () => {
  for (const bullets of [
    ["Wrote the help pages.\nCut the refund tickets."],
    ["Wrote them.", "", "Ran them."],
  ]) {
    const before = { ...PAGES, bullets };
    const shown = profileView(SAVED, [ORCHARD, before]).jobs[0]?.entries[0];
    assert.ok(shown !== undefined);
    // The form sends its text trimmed, as readEntry reads it.
    const input = { jobId: "1", entryId: "3", ...shown, text: shown.text.trim() };
    assert.deepEqual(editedEntry(input, before).bullets, bullets);
  }
});

void test("an edit names an entry saved under the job it names, and nothing else", () => {
  const rows = [SENIOR, ORCHARD, KESTREL, STUDY, PAGES, PRIZE];
  const edit = (jobId: string, entryId: string | null) => entryToSave(rows, { jobId, entryId });
  assert.deepEqual(edit("1", "3"), { job: ORCHARD, before: PAGES });
  assert.deepEqual(edit("6", null), { job: SENIOR, before: undefined });
  assert.deepEqual(edit("6", "3"), { missing: "3" });
  assert.deepEqual(edit("2", "4"), { missing: "4" });
  assert.deepEqual(edit("1", "5"), { missing: "5" });
  assert.deepEqual(edit("1", "2"), { missing: "2" });
  assert.deepEqual(edit("3", null), { missing: "3" });
  assert.deepEqual(edit("9", "3"), { missing: "9" });
});
