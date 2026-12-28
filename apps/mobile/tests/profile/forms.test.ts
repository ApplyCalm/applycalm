// The forms of My profile on the phone: the fields each opens with and what its save sends.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Option } from "effect";
import {
  baseOf,
  type FormBase,
  type FormOf,
  isKept,
  readForm,
  readOf,
  saveCallOf,
} from "../../src/profile/forms.ts";
import { ENTRY, JOB, PROFILE, STUDY } from "./profile-here.ts";

const base = (of: FormOf, value: unknown): FormBase =>
  Option.getOrThrow(baseOf(of, value)) ?? assert.fail("It is there");
const sends = (of: FormOf, value: unknown, change: Record<string, string> = {}) => {
  const opened = base(of, value);
  return readForm(of, opened, { ...opened.fields, ...change });
};

void test("the contact facts open as they are and are sent whole", () => {
  const sent = {
    name: "Rana Example",
    headline: "",
    email: "rana@example.com",
    phone: "0100",
    place: "",
    notice: "",
    links: ["example.com/rana", "example.org"],
    rightToWork: [],
    languages: ["Arabic, native"],
  };
  const change = { phone: " 0100 ", links: "example.com/rana\n\nexample.org\n" };
  assert.deepEqual(sends({ kind: "contact" }, PROFILE, change), { input: sent });
  const { contact: _none, ...without } = PROFILE;
  assert.deepEqual(sends({ kind: "contact" }, without), { problems: { name: "required" } });
});

void test("what the person looks for opens with its salary, and may be emptied", () => {
  const of = { kind: "preferences" } as const;
  assert.deepEqual(sends(of, PROFILE), { input: PROFILE.preferences });
  const none = { roles: "", remote: "", salaryLow: "" };
  assert.deepEqual(sends(of, PROFILE, none), { input: { roles: [], places: [], remote: false } });
  assert.deepEqual(sends(of, PROFILE, { currency: "" }), { problems: { currency: "currency" } });
  const { preferences: _none, ...without } = PROFILE;
  assert.deepEqual(base(of, without).fields["salaryPer"], "year");
});

void test("a job opens with its years, and one the person still has ends in none", () => {
  const of = { kind: "job", id: "1" } as const;
  const sent = { jobId: "1", company: "Sample Geo", role: "Cartographer", from: "2021", to: null };
  assert.deepEqual(sends(of, JOB), { input: sent });
  const ended = sends(of, JOB, { current: "", to: "٢٠٢٤" });
  assert.deepEqual(ended, { input: { ...sent, to: "2024" } });
  assert.deepEqual(sends(of, JOB, { current: "" }), { problems: { to: "toMissing" } });
  assert.deepEqual(base(of, JOB).removal, {
    mark: JOB.removal.mark,
    name: "Cartographer",
    company: "Sample Geo",
    entries: JOB.entries,
    cvs: JOB.removal.cvs,
  });
});

void test("a skill with a comma stays one while nobody changes the skills", () => {
  const of = { kind: "work", id: "1" } as const;
  const text = "Drew train routes.\nChecked them.";
  assert.deepEqual(sends(of, JOB), { input: { jobId: "1", text, skills: JOB.skills } });
  const typed = sends(of, JOB, { skills: "QGIS، Ink" });
  assert.deepEqual(typed, { input: { jobId: "1", text, skills: ["QGIS", "Ink"] } });
  assert.equal(base(of, JOB).removal, undefined);
});

void test("an entry names its job, one with no job names none, and a new one the job it goes under", () => {
  const sent = { name: "Night map", text: "Drew it.", skills: ["Ink"], useInCvs: true };
  const of = { kind: "entry", id: "2" } as const;
  assert.deepEqual(sends(of, ENTRY), { input: { jobId: "1", entryId: "2", ...sent } });
  assert.deepEqual(base(of, ENTRY).owner?.names, ["Sample Geo", "Cartographer"]);
  assert.deepEqual(sends(of, { ...ENTRY, job: null }), {
    input: { jobId: null, entryId: "2", ...sent },
  });
  const added = { kind: "entry", id: null, job: "1" } as const;
  assert.deepEqual(sends(added, PROFILE, { name: "Bus map", use: "" }), {
    input: { jobId: "1", entryId: null, name: "Bus map", text: "", skills: [], useInCvs: false },
  });
  assert.equal(Option.getOrThrow(baseOf({ ...added, job: "9" }, PROFILE)), null);
});

void test("a study and a certification may lack their years, and a new row names no mark", () => {
  const study = sends({ kind: "study", id: "4" }, STUDY);
  assert.deepEqual(study, {
    input: {
      studyId: "4",
      what: "BSc Geography",
      where: "Northgate College",
      from: null,
      to: "2019",
    },
  });
  const added = { kind: "certification", id: null } as const;
  assert.equal(base(added, PROFILE).mark, undefined);
  assert.deepEqual(sends(added, PROFILE, { name: "First aid" }), {
    input: { certificationId: null, name: "First aid", issuer: "", year: null },
  });
});

void test("a list the computer would refuse is named before it is sent", () => {
  const long = "a".repeat(201);
  assert.deepEqual(sends({ kind: "contact" }, PROFILE, { links: long }), {
    problems: { links: "lines" },
  });
  const many = Array.from({ length: 51 }, (_, at) => `Skill ${at}`).join(", ");
  assert.deepEqual(sends({ kind: "entry", id: "2" }, ENTRY, { skills: many }), {
    problems: { skills: "lines" },
  });
});

void test("each form reads with one call and saves with its own", () => {
  assert.deepEqual(readOf({ kind: "contact" }), ["getProfile"]);
  assert.deepEqual(readOf({ kind: "job", id: null }), ["getProfile"]);
  assert.deepEqual(readOf({ kind: "work", id: "1" }), ["profileRow", "1"]);
  assert.equal(saveCallOf({ kind: "work", id: "1" }), "saveJobWork");
});

void test("a row of another kind, or none, is gone, and what is no row is not understood", () => {
  const of = { kind: "study", id: "1" } as const;
  assert.equal(Option.getOrThrow(baseOf(of, JOB)), null);
  assert.equal(Option.getOrThrow(baseOf(of, null)), null);
  assert.ok(Option.isNone(baseOf(of, { kind: "study" })));
});

void test("what the computer has is the save's own, an empty line and a double skill aside", () => {
  const of = { kind: "entry", id: "2" } as const;
  const opened = base(of, ENTRY);
  const fields = { ...opened.fields, text: "One\n\nTwo ", skills: "Ink, Ink" };
  const now = base(of, { ...ENTRY, text: "One\nTwo", skills: ["Ink"] });
  assert.equal(isKept(of, { base: opened, fields }, now), true);
  assert.equal(isKept(of, { base: opened, fields }, opened), false);
});

void test("a new row is there once one with its name is that was not before", () => {
  const of = { kind: "study", id: null } as const;
  const opened = base(of, PROFILE);
  const same = { ...opened.fields, what: "BSc Geography ", where: "Northgate College" };
  assert.equal(isKept(of, { base: opened, fields: same }, opened), false);
  const added = { id: "9", what: "BSc Geography", where: "Northgate College" };
  const now = base(of, { ...PROFILE, studies: [...PROFILE.studies, added] });
  assert.equal(isKept(of, { base: opened, fields: same }, now), true);
  assert.equal(isKept(of, { base: opened, fields: { ...same, what: "MSc" } }, now), false);
});
