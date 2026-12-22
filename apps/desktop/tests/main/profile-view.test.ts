import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredCv } from "@applycalm/core/cvs";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import {
  certificationEntry,
  editedEntry,
  editedRole,
  editedWork,
  entryToSave,
  profileView,
  roleEntry,
  storedProfile,
  studyEntry,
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
  assert.deepEqual(profileView(undefined, [], []), {
    jobs: [],
    others: [],
    studies: [],
    certifications: [],
    skills: [],
    cvs: [],
  });
});

void test("an entry saved with one skill twice shows it once", () => {
  const twice = { ...PAGES, skills: ["SQL", "Writing", "SQL"] };
  const [entry] = profileView(SAVED, [ORCHARD, twice], []).jobs[0]?.entries ?? [];
  assert.deepEqual(entry?.skills, ["SQL", "Writing"]);
});

void test("each job holds the entries saved under it, in the order they were added", () => {
  const view = profileView(SAVED, [SENIOR, ORCHARD, KESTREL, STUDY, PAGES, PRIZE], []);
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
    { id: "5", what: "BSc Computer Science", where: "Example University", from: 2017, to: 2021 },
  ]);
  assert.deepEqual(view.skills, ["Writing", "SQL"]);
});

void test("the contact facts and preferences leave out each fact the person did not give", () => {
  assert.deepEqual(profileView(SAVED, [], []).preferences, { roles: [], places: [], remote: true });
  assert.deepEqual(profileView(SAVED, [], []).contact, {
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
  const job = {
    jobId: null,
    company: "Orchard Lane",
    role: "Support engineer",
    from: "2023",
    to: null,
  };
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
  const shown = profileView(SAVED, [ORCHARD, PAGES], []).jobs[0]?.entries[0];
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
    const shown = profileView(SAVED, [ORCHARD, before], []).jobs[0]?.entries[0];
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

/** An entry an import saved at a company with no job on the profile. */
const TALK: StoredEntry = {
  ...blank,
  id: 7,
  type: "project",
  org: "Northgate Code Club",
  title: "Saturday coding club",
  bullets: ["Taught HTML to teenagers."],
};

void test("an entry under no job can be edited, and only one under no job", () => {
  const rows = [ORCHARD, PAGES, TALK];
  assert.deepEqual(entryToSave(rows, { jobId: null, entryId: "7" }), {
    job: undefined,
    before: TALK,
  });
  assert.deepEqual(entryToSave(rows, { jobId: null, entryId: "3" }), { missing: "3" });
  assert.deepEqual(entryToSave(rows, { jobId: null, entryId: "1" }), { missing: "1" });
});

const CERTIFIED: StoredEntry = {
  ...blank,
  id: 8,
  type: "certification",
  org: "Inclusive Web Institute",
  title: "Web accessibility",
  startDate: "2021-05",
};

void test("My profile shows entries under no job, every study, and certifications with one year", () => {
  const evening = { ...STUDY, id: 9, title: "Evening course", startDate: null, endDate: "2016" };
  const view = profileView(SAVED, [ORCHARD, PAGES, TALK, STUDY, evening, CERTIFIED], []);
  assert.deepEqual(view.others, [
    {
      id: "7",
      company: "Northgate Code Club",
      name: "Saturday coding club",
      text: "Taught HTML to teenagers.",
      skills: [],
      useInCvs: true,
    },
  ]);
  assert.deepEqual(
    view.studies.map((study) => [study.id, study.from, study.to]),
    [
      ["5", 2017, 2021],
      ["9", undefined, 2016],
    ],
  );
  assert.deepEqual(view.certifications, [
    { id: "8", name: "Web accessibility", issuer: "Inclusive Web Institute", year: 2021 },
  ]);
});

void test("My profile knows which rows each CV shows, so a removal can name the CVs", () => {
  const cv: StoredCv = {
    id: 1,
    name: "Support",
    language: "en",
    title: "Support engineer",
    summary: "",
    entryIds: [1, 3],
    skillOrder: [],
    template: "clean-classic",
    lastUsedAt: null,
    updatedAt: "2026-12-02T09:30:00.000Z",
  };
  const shown = [{ id: "1", name: "Support", rows: ["1", "3"] }];
  assert.deepEqual(profileView(SAVED, [ORCHARD, PAGES], [cv]).cvs, shown);
});

void test("a job shows as its work the lines and skills an import kept on it, and one with neither none", () => {
  const own = {
    ...ORCHARD,
    bullets: ["Answered the billing tickets.", "Wrote the replies."],
    skills: ["Zendesk", "SQL", "Zendesk"],
  };
  const skillsOnly = { ...KESTREL, skills: ["Maps"] };
  // Lines that are all blank show nothing, so a job with only those has no work to show.
  const blankLines = { ...SENIOR, bullets: ["", "  "] };
  const [first, second, third] = profileView(SAVED, [own, skillsOnly, blankLines], []).jobs;
  assert.deepEqual(first?.work, {
    text: "Answered the billing tickets.\nWrote the replies.",
    skills: ["Zendesk", "SQL"],
  });
  assert.deepEqual(second?.work, { text: "", skills: ["Maps"] });
  assert.ok(third !== undefined && !("work" in third));
});

void test("a job's work changed in its form keeps the job's company, role, years and use in CVs", () => {
  const before = { ...KESTREL, bullets: ["Drew the bus maps."], skills: ["Maps"], useInCvs: false };
  const { id: _id, ...kept } = before;
  // A line break may come as "\r\n", as Windows writes it.
  const text = "Drew the bus maps.\r\n\r\nFixed the legend.\nPrinted it.";
  assert.deepEqual(editedWork({ jobId: "2", text, skills: ["QGIS"] }, before), {
    ...kept,
    bullets: ["Drew the bus maps.", "Fixed the legend.", "Printed it."],
    skills: ["QGIS"],
  });
});

void test("a job's work saved unchanged keeps its lines as the import wrote them", () => {
  for (const bullets of [
    ["Drew the bus maps\nfor the city."],
    ["Drew them.", "", "Printed them."],
    ["Drew the bus maps\r\nfor the city.", "Printed them."],
  ]) {
    const before = { ...KESTREL, bullets };
    const shown = profileView(SAVED, [before], []).jobs[0]?.work;
    assert.ok(shown !== undefined);
    // A text box gives each line break as "\n", and the form sends its text trimmed.
    const input = { jobId: "2", text: shown.text.replaceAll("\r\n", "\n").trim(), skills: [] };
    assert.deepEqual(editedWork(input, before).bullets, bullets);
  }
});

void test("an edited job keeps what the form does not show", () => {
  const input = { jobId: "1", company: "Orchard Lane Ltd", role: "Lead", from: "2022", to: "2024" };
  const before = { ...ORCHARD, bullets: ["Ran the support team."], skills: ["SQL"] };
  const { id: _id, ...kept } = before;
  assert.deepEqual(editedRole(input, before), {
    ...kept,
    org: "Orchard Lane Ltd",
    title: "Lead",
    startDate: "2022",
    endDate: "2024",
  });
});

void test("a study keeps its years as given, and a certification its one year as its end", () => {
  const study = { studyId: null, what: "BSc", where: "Northgate", from: null, to: "2019" };
  assert.deepEqual(studyEntry(study), {
    ...blank,
    type: "education",
    org: "Northgate",
    title: "BSc",
    endDate: "2019",
  });
  const found = { certificationId: null, name: "Web accessibility", issuer: "", year: "2021" };
  assert.deepEqual(certificationEntry(found), {
    ...blank,
    type: "certification",
    org: "",
    title: "Web accessibility",
    endDate: "2021",
  });
});
