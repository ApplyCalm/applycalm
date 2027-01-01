// What the page may ask of the search for jobs, before the main process does any of it (AGENTS.md,
// rule 26).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  CHOSEN_MAX,
  JobRowIdSchema,
  LookHereSchema,
  NewLookSchema,
  SayNoSchema,
  SetFilterSchema,
  StartChosenSchema,
  WISH_MAX,
} from "../../src/shared/find-jobs.ts";

const takes = <S extends Schema.Top>(schema: S, input: unknown) => Schema.is(schema)(input);

const wishes = (count: number) => Array.from({ length: count }, (_, at) => `Wish ${String(at)}`);
const chosen = (job: string, cv = "7") => ({ job, cv });

void test("a yes starts from one to ten jobs, each named once by its number", () => {
  const jobs = Array.from({ length: CHOSEN_MAX }, (_, at) => chosen(String(at + 1)));
  const to = { provider: "codex", model: null };
  const yes = { search: "4", jobs, adjust: true, goOn: true, to };
  assert.equal(CHOSEN_MAX, 10);
  assert.ok(takes(StartChosenSchema, yes));
  assert.ok(!takes(StartChosenSchema, { ...yes, jobs: [] }));
  assert.ok(!takes(StartChosenSchema, { ...yes, jobs: [...jobs, chosen("11")] }));
  assert.ok(!takes(StartChosenSchema, { ...yes, jobs: [chosen("1"), chosen("1", "8")] }));
  const address = "https://jobs.example.com/1";
  assert.ok(!takes(StartChosenSchema, { ...yes, jobs: [chosen(address)] }));
  assert.ok(!takes(StartChosenSchema, { ...yes, jobs: [chosen("1", "My CV")] }));
});

void test("a wish is some words on one line, and a look has at most a dozen", () => {
  const decode = Schema.decodeUnknownSync(NewLookSchema);
  assert.deepEqual(decode({ wishes: ["  مهندس واجهات  "] }), { wishes: ["مهندس واجهات"] });
  assert.ok(!takes(NewLookSchema, { wishes: [] }));
  assert.ok(!takes(NewLookSchema, { wishes: [""] }));
  assert.ok(!takes(NewLookSchema, { wishes: ["two\nlines"] }));
  assert.ok(!takes(NewLookSchema, { wishes: ["x".repeat(WISH_MAX + 1)] }));
  assert.ok(takes(NewLookSchema, { wishes: wishes(12) }));
  assert.ok(!takes(NewLookSchema, { wishes: wishes(13) }));
});

void test("the page never gives an address to read, only the site whose card it shows", () => {
  const rest = { more: false, again: false, skip: [] };
  const ask = { search: null, page: null, wishes: [], agreed: null, ...rest };
  assert.ok(takes(LookHereSchema, ask));
  // What is looked at again is a search, and the pages to leave are named by their numbers.
  assert.ok(takes(LookHereSchema, { ...ask, search: "4", again: true, skip: ["2"] }));
  assert.ok(!takes(LookHereSchema, { ...ask, again: true }));
  const skip = ["https://jobs.example.com/list"];
  assert.ok(!takes(LookHereSchema, { ...ask, search: "4", again: true, skip }));
  const to = { provider: "codex", model: null };
  const agreed = { site: "jobs.example.com", to };
  assert.ok(takes(LookHereSchema, { ...ask, search: "4", agreed }));
  assert.ok(!takes(LookHereSchema, { ...ask, agreed: { site: agreed.site } }));
  assert.ok(takes(LookHereSchema, { ...ask, search: "4", page: "2" }));
  assert.ok(!takes(LookHereSchema, { ...ask, page: "https://jobs.example.com/list" }));
  // A listed page is one of a search.
  assert.ok(!takes(LookHereSchema, { ...ask, page: "2" }));
  const list = { site: "https://jobs.example.com/list", to };
  assert.ok(!takes(LookHereSchema, { ...ask, agreed: list }));
});

void test("a job is opened by its number, and the list's own page by none", () => {
  const address = "https://jobs.example.com/1";
  assert.ok(takes(JobRowIdSchema, { search: "4", job: "2", place: null }));
  assert.ok(takes(JobRowIdSchema, { search: "4", job: "2", place: "7" }));
  assert.ok(takes(JobRowIdSchema, { search: "4", job: null, place: null }));
  assert.ok(!takes(JobRowIdSchema, { search: "4", job: address, place: null }));
  assert.ok(!takes(JobRowIdSchema, { search: "4", job: "2", place: address }));
});

void test("a no names a job of a search by its number", () => {
  assert.ok(takes(SayNoSchema, { search: "4", job: "2", no: true }));
  assert.ok(!takes(SayNoSchema, { search: "4", job: null, no: true }));
  assert.ok(!takes(SayNoSchema, { search: "4", job: "2" }));
});

void test("the page answers a question or sets a filter, and never opens a question itself", () => {
  const set = { search: "4", label: "German" };
  for (const keep of ["out", "plus", "only", "show"])
    assert.ok(takes(SetFilterSchema, { ...set, keep }));
  assert.ok(!takes(SetFilterSchema, { ...set, keep: "ask" }));
});
