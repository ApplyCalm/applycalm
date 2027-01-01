// The marks of the profile as a phone shows it: each change of what the person read makes another
// mark, and a change of another part makes none. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredCv } from "../src/cvs.ts";
import type { StoredEntry, StoredProfile } from "../src/profile.ts";
import {
  contactSeen,
  goesWith,
  preferencesSeen,
  removalSeen,
  rowSeen,
  setupSeen,
} from "../src/profile-seen.ts";

const PROFILE: StoredProfile = {
  fullName: "Rana Example",
  headline: null,
  notice: null,
  languages: [],
  email: "rana@example.com",
  phone: null,
  location: "Leeds",
  links: [],
  workAuthorization: [],
  preferences: { targetRoles: "Cartographer" },
  updatedAt: "2026-12-28T08:00:00.000Z",
};
const JOB: StoredEntry = {
  id: 1,
  type: "role",
  org: "Sample Geo",
  title: "Cartographer",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew train routes."],
  skills: ["QGIS"],
  useInCvs: true,
  roleId: null,
};
const MAP: StoredEntry = { ...JOB, id: 2, type: "project", title: "Night map", roleId: 1 };
const STUDY: StoredEntry = { ...JOB, id: 3, type: "education", title: "BSc Geography" };
const CV: StoredCv = {
  id: 7,
  name: "Maps",
  language: "en",
  title: "",
  summary: "",
  entryIds: [2],
  template: "modern",
  skillOrder: [],
  lastUsedAt: null,
  updatedAt: "2026-12-28T08:00:00.000Z",
};
const distinct = (marks: readonly string[]) => assert.equal(new Set(marks).size, marks.length);

void test("each contact fact and each preference has its part in the mark of its own form", () => {
  const facts: readonly Partial<StoredProfile>[] = [
    {},
    { fullName: "Rana" },
    { headline: "Maps" },
    { email: null },
    { phone: "0100" },
    { location: null },
    { notice: "Now" },
    { links: ["a"] },
    { workAuthorization: ["a"] },
    { languages: ["a"] },
  ];
  distinct([contactSeen(undefined), ...facts.map((fact) => contactSeen({ ...PROFILE, ...fact }))]);
  const wishes: readonly Record<string, string>[] = [
    {},
    { targetRoles: "Guide" },
    { targetLocations: "Leeds" },
    { remote: "yes" },
    { salaryFrom: "1", salaryCurrency: "GBP" },
    { salaryTo: "1", salaryCurrency: "GBP" },
    { salaryFrom: "1", salaryCurrency: "EUR" },
    { salaryFrom: "1", salaryCurrency: "GBP", salaryPer: "month" },
  ];
  distinct(wishes.map((preferences) => preferencesSeen({ ...PROFILE, preferences })));
  distinct([
    setupSeen(undefined),
    ...facts.map((fact) => setupSeen({ ...PROFILE, ...fact })),
    ...wishes.map((preferences) => setupSeen({ ...PROFILE, preferences })),
  ]);
  const other = { ...PROFILE, preferences: {}, updatedAt: "2026-12-28T09:00:00.000Z" };
  assert.equal(contactSeen(other), contactSeen(PROFILE));
  assert.equal(preferencesSeen({ ...PROFILE, email: null }), preferencesSeen(PROFILE));
});

void test("every part of a row has its part in the row's mark", () => {
  const changes: readonly Partial<StoredEntry>[] = [
    {},
    { id: 9 },
    { type: "project" },
    { org: "Hill Club" },
    { title: "Guide" },
    { startDate: "2020" },
    { endDate: "2024" },
    { bullets: [] },
    { skills: [] },
    { useInCvs: false },
    { roleId: 4 },
  ];
  distinct(changes.map((change) => rowSeen({ ...JOB, ...change })));
});

void test("a removal's mark covers the entries under a job and the CVs that show any of them", () => {
  const rows = [JOB, MAP, STUDY];
  const goes = goesWith(JOB, rows, [CV]);
  assert.deepEqual([goes.under, goes.cvs], [[MAP], [CV]]);
  assert.deepEqual(goesWith(STUDY, rows, [CV]).cvs, []);
  distinct([
    removalSeen(goes),
    removalSeen(goesWith(JOB, [JOB, { ...MAP, title: "Day map" }], [CV])),
    removalSeen(goesWith(JOB, [JOB, MAP, { ...MAP, id: 4 }], [CV])),
    removalSeen(goesWith(JOB, rows, [{ ...CV, name: "Trains" }])),
    removalSeen(goesWith(JOB, rows, [CV, { ...CV, id: 8 }])),
    removalSeen(goesWith(JOB, rows, [])),
  ]);
  // The CV used last comes first in their list, and a use changes nothing the question says.
  const other = { ...CV, id: 8, name: "Trains" };
  assert.deepEqual(goesWith(JOB, rows, [other, CV]).cvs, [CV, other]);
  assert.equal(
    removalSeen(goesWith(JOB, rows, [other, CV])),
    removalSeen(goesWith(JOB, rows, [CV, other])),
  );
  const used = { ...CV, lastUsedAt: "2026-12-05T00:00:00.000Z" };
  assert.equal(removalSeen(goesWith(JOB, rows, [used])), removalSeen(goes));
  // What else a CV says is no part of what the question names.
  assert.equal(removalSeen(goesWith(JOB, rows, [{ ...CV, title: "Lead" }])), removalSeen(goes));
});
