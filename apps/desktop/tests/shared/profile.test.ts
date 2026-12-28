import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  CertificationInputSchema,
  ContactInputSchema,
  EntryInputSchema,
  JobInputSchema,
  JobWorkInputSchema,
  RowIdSchema,
  StudyInputSchema,
} from "@applycalm/core/profile-inputs";

// Made-up data only (AGENTS.md, rule 8).
const CONTACT = {
  name: "Rana Example",
  headline: "",
  email: "rana@example.com",
  phone: "",
  place: "Alexandria",
  notice: "",
  links: ["example.com/rana"],
  rightToWork: [],
  languages: ["Arabic, native"],
};
const JOB = {
  jobId: null,
  company: "Orchard Lane",
  role: "Support engineer",
  from: "2023",
  to: null,
};
const STUDY = { studyId: null, what: "BSc", where: "Northgate College", from: null, to: "2019" };
const CERTIFICATION = { certificationId: null, name: "Web accessibility", issuer: "", year: null };
const ENTRY = {
  jobId: "3",
  entryId: null,
  name: "Help pages",
  text: "Wrote the help pages for the billing page.",
  skills: ["Writing"],
  useInCvs: true,
};

const takes = <T>(schema: Schema.Codec<T>, value: unknown) => Schema.is(schema)(value);
const losing = (length: number) =>
  Array.from({ length }, (_, at) => ({ id: String(at + 1), name: "Maps" }));

void test("the page's three profile messages pass their checks as the forms send them", () => {
  assert.equal(takes(ContactInputSchema, CONTACT), true);
  assert.equal(takes(JobInputSchema, JOB), true);
  assert.equal(takes(JobInputSchema, { ...JOB, to: "2025" }), true);
  assert.equal(takes(EntryInputSchema, ENTRY), true);
  assert.equal(takes(EntryInputSchema, { ...ENTRY, entryId: "12" }), true);
});

void test("a job, a study and a certification are sent new or with the id of the one they change", () => {
  assert.equal(takes(JobInputSchema, { ...JOB, jobId: "4" }), true);
  assert.equal(takes(StudyInputSchema, STUDY), true);
  assert.equal(takes(StudyInputSchema, { ...STUDY, studyId: "5", from: "2016" }), true);
  assert.equal(takes(CertificationInputSchema, CERTIFICATION), true);
  assert.equal(takes(CertificationInputSchema, { ...CERTIFICATION, year: "2021" }), true);
  assert.equal(takes(RowIdSchema, "12"), true);
});

void test("a job already saved may keep an unknown start year, and a new one may not", () => {
  assert.equal(takes(JobInputSchema, { ...JOB, jobId: "4", from: null }), true);
  assert.equal(takes(JobInputSchema, { ...JOB, from: null }), false);
});

void test("an entry under no job may be changed, and never added", () => {
  assert.equal(takes(EntryInputSchema, { ...ENTRY, jobId: null, entryId: "7" }), true);
  assert.equal(takes(EntryInputSchema, { ...ENTRY, jobId: null, entryId: null }), false);
});

void test("an entry's save names up to 500 CVs that lose it, and no more", () => {
  const kept = { ...ENTRY, entryId: "7", useInCvs: false };
  assert.equal(takes(EntryInputSchema, { ...kept, losing: losing(500) }), true);
  assert.equal(takes(EntryInputSchema, { ...kept, losing: losing(501) }), false);
  const long = [{ id: "1", name: "a".repeat(201) }];
  assert.equal(takes(EntryInputSchema, { ...kept, losing: long }), false);
});

void test("a name, a company, a role or an entry name that is empty or blank is refused", () => {
  assert.equal(takes(ContactInputSchema, { ...CONTACT, name: "  " }), false);
  assert.equal(takes(StudyInputSchema, { ...STUDY, what: "\t" }), false);
  assert.equal(takes(ContactInputSchema, { ...CONTACT, name: "" }), false);
  assert.equal(takes(JobInputSchema, { ...JOB, company: "" }), false);
  assert.equal(takes(JobInputSchema, { ...JOB, role: "" }), false);
  assert.equal(takes(EntryInputSchema, { ...ENTRY, name: "" }), false);
  assert.equal(takes(StudyInputSchema, { ...STUDY, what: "" }), false);
  assert.equal(takes(StudyInputSchema, { ...STUDY, where: "" }), false);
  assert.equal(takes(CertificationInputSchema, { ...CERTIFICATION, name: "" }), false);
});

void test("a year that is not four Latin digits is refused", () => {
  for (const from of ["23", "٢٠٢٣", "2023-04", "twenty"])
    assert.equal(takes(JobInputSchema, { ...JOB, from }), false, from);
  assert.equal(takes(StudyInputSchema, { ...STUDY, to: "19" }), false);
  assert.equal(takes(CertificationInputSchema, { ...CERTIFICATION, year: "٢٠٢١" }), false);
});

void test("an id that is not a row's number is refused", () => {
  for (const jobId of ["", "-1", "1.5", "lumen-atlas"]) {
    assert.equal(takes(EntryInputSchema, { ...ENTRY, jobId }), false, jobId);
    assert.equal(takes(JobInputSchema, { ...JOB, jobId }), false, jobId);
    assert.equal(takes(RowIdSchema, jobId), false, jobId);
  }
});

void test("text past its bound is refused, so the page cannot fill the disk", () => {
  assert.equal(takes(ContactInputSchema, { ...CONTACT, name: "a".repeat(201) }), false);
  // An entry's text and a job's own lines may run to what an import keeps: 30 lines of 1,000
  // characters.
  const most = Array.from({ length: 30 }, () => "a".repeat(1000)).join("\n");
  assert.equal(takes(EntryInputSchema, { ...ENTRY, text: most }), true);
  assert.equal(takes(EntryInputSchema, { ...ENTRY, text: `${most}a` }), false);
  assert.equal(takes(JobWorkInputSchema, { jobId: "4", text: most, skills: [] }), true);
  assert.equal(takes(JobWorkInputSchema, { jobId: "4", text: `${most}a`, skills: [] }), false);
  assert.equal(takes(ContactInputSchema, { ...CONTACT, links: Array(51).fill("x") }), false);
});
