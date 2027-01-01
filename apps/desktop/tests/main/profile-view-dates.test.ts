// What a form of My profile, which shows years alone, leaves of dates with months (Next 1121).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredEntry } from "@applycalm/core/profile";
import { editedCertification, editedRole, editedStudy } from "../../src/main/profile-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const ORCHARD: StoredEntry = {
  id: 1,
  type: "role",
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2023-04",
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};
const STUDY: StoredEntry = { ...ORCHARD, id: 5, type: "education", title: "BSc" };
const CERTIFIED: StoredEntry = {
  ...ORCHARD,
  id: 8,
  type: "certification",
  org: "Inclusive Web Institute",
  title: "Web accessibility",
  startDate: "2021-05",
};
type Years = readonly [from: string | null, to: string | null];

void test("a job and a study keep the month of each year their form sends back as it showed it", () => {
  const dated = { startDate: "2021-03", endDate: "2023-11" };
  const ends: readonly (readonly [Years, Years])[] = [
    [
      ["2021", "2023"],
      ["2021-03", "2023-11"],
    ],
    [
      ["2020", "2023"],
      ["2020", "2023-11"],
    ],
    [
      ["2021", "2022"],
      ["2021-03", "2022"],
    ],
    // No end is "now" for a job, and no year given for a study.
    [
      ["2021", null],
      ["2021-03", null],
    ],
    [
      [null, "2023"],
      [null, "2023-11"],
    ],
  ];
  for (const [[from, to], saved] of ends) {
    const job = { jobId: "1", company: "Orchard Lane", role: "Lead", from, to };
    const role = editedRole(job, { ...ORCHARD, ...dated });
    assert.deepEqual([role.title, role.startDate, role.endDate], ["Lead", ...saved]);
    const course = { studyId: "5", what: "MSc", where: "Northgate", from, to };
    const study = editedStudy(course, { ...STUDY, ...dated });
    assert.deepEqual([study.title, study.startDate, study.endDate], ["MSc", ...saved]);
  }
  const still = { jobId: "1", company: "Orchard Lane", role: "Lead", from: "2023", to: "2023" };
  const ended = editedRole(still, ORCHARD);
  assert.deepEqual([ended.startDate, ended.endDate], ["2023-04", "2023"], "an end it had not");
});

void test("a certification keeps its dates while its form sends back the one year it shows", () => {
  const input = { certificationId: "8", name: "Web access", issuer: "Web Institute" };
  const saved = (year: string | null, dates: Partial<StoredEntry>) => {
    const { title, startDate, endDate } = editedCertification(
      { ...input, year },
      { ...CERTIFIED, ...dates },
    );
    return [title, startDate, endDate];
  };
  // An import may have written its one date as the start, or given both.
  assert.deepEqual(saved("2021", {}), ["Web access", "2021-05", null]);
  const both = { startDate: "2020-02", endDate: "2023-02" };
  assert.deepEqual(saved("2023", both), ["Web access", "2020-02", "2023-02"]);
  assert.deepEqual(saved("2022", {}), ["Web access", null, "2022"]);
  assert.deepEqual(saved("2022", both), ["Web access", null, "2022"]);
  assert.deepEqual(saved(null, both), ["Web access", null, null]);
  assert.deepEqual(saved(null, { startDate: null }), ["Web access", null, null]);
});
