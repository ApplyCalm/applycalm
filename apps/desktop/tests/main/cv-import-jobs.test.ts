import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredEntry } from "@applycalm/core/profile";
import type { ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { heldAs, type ImportJob, jobsOf } from "../../src/main/cv-import-jobs.ts";

// Made-up data only (AGENTS.md, rule 8): Maya's jobs at Corvid Studio.
const found = (fields: Partial<ProposedEntry>): ProposedEntry => ({
  id: "x",
  type: "project",
  org: "Corvid Studio",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  files: ["maya.pdf"],
  ...fields,
});
const stored = (id: number, fields: Partial<StoredEntry>): StoredEntry => ({
  id,
  type: "role",
  org: "Corvid Studio",
  title: "Engineer",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
  ...fields,
});
const shape = (jobs: readonly ImportJob[]) =>
  jobs.map((job) => ({
    role: job.role?.id ?? null,
    held: job.held?.id ?? null,
    entries: job.entries.map((entry) => entry.id),
  }));

const HELD = stored(1, { startDate: "2018-01", endDate: "2020-06" });

void test("a job is one My profile holds only when their dates overlap", () => {
  const corrected = found({ type: "role", title: "engineer ", startDate: "2019-03" });
  const rehired = found({ type: "role", title: "Engineer", startDate: "2024", endDate: null });
  assert.equal(heldAs(corrected, [HELD]), HELD);
  assert.equal(heldAs(rehired, [HELD]), undefined);
});

void test("a job with no start date, on either side, is matched on its title", () => {
  const undated = found({ type: "role", title: "Engineer" });
  assert.equal(heldAs(undated, [HELD]), HELD);
  assert.equal(
    heldAs(found({ type: "role", title: "Engineer", startDate: "2024" }), [stored(2, {})])?.id,
    2,
  );
});

void test("each job keeps the entries whose dates it holds, and the latest job the rest", () => {
  const jobs = jobsOf(
    [
      found({ id: "eng", type: "role", title: "Engineer", startDate: "2019", endDate: "2021-05" }),
      found({ id: "lead", type: "role", title: "Lead", startDate: "2021-06" }),
      found({ id: "tiles", title: "Map tiles", startDate: "2020" }),
      found({ id: "sync", title: "Offline sync" }),
      found({ id: "talk", type: "achievement", title: "Spoke at a meetup", startDate: "2022" }),
    ],
    [],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: null, entries: ["tiles"] },
    { role: "lead", held: null, entries: ["sync", "talk"] },
  ]);
});

// An entry with one date keeps it as its end, as the owner chose on 2026-12-07 (council on 153).
void test("an entry with one date sits under the job that holds that date", () => {
  const jobs = jobsOf(
    [
      found({ id: "eng", type: "role", title: "Engineer", startDate: "2019", endDate: "2021-05" }),
      found({ id: "lead", type: "role", title: "Lead", startDate: "2021-06" }),
      found({ id: "tiles", title: "Map tiles", endDate: "2020" }),
      found({ id: "award", type: "achievement", title: "Award", endDate: "2022" }),
    ],
    [],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: null, entries: ["tiles"] },
    { role: "lead", held: null, entries: ["award"] },
  ]);
});

void test("a job with one date holds the entries of that year, and is the latest when it is", () => {
  const jobs = jobsOf(
    [
      found({ id: "eng", type: "role", title: "Engineer", startDate: "2019", endDate: "2021" }),
      found({ id: "gig", type: "role", title: "Contractor", endDate: "2024" }),
      found({ id: "audit", title: "Audit", endDate: "2024-03" }),
      found({ id: "sync", title: "Offline sync" }),
    ],
    [],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: null, entries: [] },
    { role: "gig", held: null, entries: ["audit", "sync"] },
  ]);
});

void test("an entry dated by a year sits under the job that ran in that year", () => {
  const jobs = jobsOf(
    [
      found({
        id: "eng",
        type: "role",
        title: "Engineer",
        startDate: "2021-06",
        endDate: "2023-05",
      }),
      found({ id: "lead", type: "role", title: "Lead", startDate: "2023-06" }),
      found({ id: "gig", type: "role", title: "Contractor", endDate: "2019-06" }),
      found({ id: "award", type: "achievement", title: "Award", endDate: "2021" }),
      found({ id: "audit", title: "Audit", endDate: "2019" }),
    ],
    [],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: null, entries: ["award"] },
    { role: "lead", held: null, entries: [] },
    { role: "gig", held: null, entries: ["audit"] },
  ]);
});

void test("a job My profile holds with no start is placed by the dates the files give it", () => {
  const files = [
    found({ id: "eng", type: "role", title: "Engineer", startDate: "2018", endDate: "2020" }),
    found({ id: "tiles", title: "Map tiles", endDate: "2019" }),
  ];
  const lead = stored(2, { title: "Lead", startDate: "2021" });
  for (const held of [stored(1, {}), stored(1, { endDate: "2020" })]) {
    assert.deepEqual(shape(jobsOf(files, [held, lead])), [
      { role: "eng", held: 1, entries: ["tiles"] },
    ]);
  }
});

void test("a job My profile holds keeps its own dates when the files give it one date", () => {
  const jobs = jobsOf(
    [
      found({ id: "eng", type: "role", title: "Engineer", endDate: "2024" }),
      found({ id: "sync", title: "Offline sync" }),
    ],
    [
      stored(1, { startDate: "2017", endDate: "2024" }),
      stored(2, { title: "Lead", startDate: "2021" }),
    ],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: 1, entries: [] },
    { role: null, held: 2, entries: ["sync"] },
  ]);
});

const top = (endDate: string): Pick<StoredEntry, "type" | "title" | "endDate"> => ({
  type: "achievement",
  title: "Top performer",
  endDate,
});

void test("two entries with one date each are one entry only when the dates overlap", () => {
  const kept = stored(5, top("2020"));
  assert.equal(heldAs(found(top("2024")), [kept]), undefined);
  assert.equal(heldAs(found(top("2020")), [kept]), kept);
});

void test("an entry is the held one with its own dates, before one whose dates only overlap", () => {
  const dated = stored(6, { startDate: "2021-05", endDate: "2022-03" });
  const ended = stored(7, { endDate: "2022" });
  const again = found({
    type: "role",
    title: "Engineer",
    startDate: "2021-05",
    endDate: "2022-03",
  });
  const once = found({ type: "role", title: "Engineer", endDate: "2022" });
  for (const held of [
    [dated, ended],
    [ended, dated],
  ]) {
    assert.equal(heldAs(again, held), dated);
    assert.equal(heldAs(once, held), ended);
  }
});

void test("an end before the start in a file is no end, and one My profile holds stays as it is", () => {
  const early = found({ type: "role", title: "Engineer", startDate: "2019", endDate: "2017" });
  assert.equal(heldAs(early, [HELD]), HELD);
  // An end My profile holds stays as it is, so another job is not taken for it and loses its end.
  const kept = stored(8, { startDate: "2021", endDate: "2019" });
  const valid = found({ type: "role", title: "Engineer", startDate: "2021", endDate: "2023" });
  assert.equal(heldAs(valid, [kept]), undefined);
});

void test("an entry sits under the job that began before it, though its end is still asked for", () => {
  const jobs = jobsOf(
    [
      found({ id: "eng", type: "role", title: "Engineer", startDate: "2020", endDate: "2019" }),
      found({ id: "lead", type: "role", title: "Lead", startDate: "2024" }),
      found({ id: "tiles", title: "Map tiles", startDate: "2020" }),
      found({ id: "sync", title: "Offline sync", startDate: "2021" }),
    ],
    [],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: null, entries: ["tiles", "sync"] },
    { role: "lead", held: null, entries: [] },
  ]);
});

void test("a job that surely ran then holds an entry before one whose end is still asked for", () => {
  const jobs = jobsOf(
    [
      found({ id: "eng", type: "role", title: "Engineer", startDate: "2018", endDate: "2024" }),
      found({ id: "gig", type: "role", title: "Contractor", startDate: "2020", endDate: "2019" }),
      found({ id: "sync", title: "Offline sync", startDate: "2023" }),
      found({ id: "later", title: "Map tiles", startDate: "2025" }),
    ],
    [],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: null, entries: ["sync"] },
    { role: "gig", held: null, entries: ["later"] },
  ]);
});

void test("a job taken again years later is a new job, and the old one keeps its own entries", () => {
  const jobs = jobsOf(
    [
      found({ id: "again", type: "role", title: "Engineer", startDate: "2024" }),
      found({ id: "kit", title: "Handoff kit", startDate: "2019" }),
      found({ id: "docs", title: "Design docs", startDate: "2025" }),
    ],
    [HELD],
  );
  assert.deepEqual(shape(jobs), [
    { role: "again", held: null, entries: ["docs"] },
    { role: null, held: 1, entries: ["kit"] },
  ]);
});

void test("education and certificates sit under no job, and what My profile holds is left out", () => {
  const jobs = jobsOf(
    [
      found({ id: "eng", type: "role", title: "Engineer", startDate: "2019" }),
      found({ id: "course", type: "certification", title: "Figma course", startDate: "2020" }),
      found({ id: "old", title: "Pattern library" }),
    ],
    [stored(2, { type: "project", title: "pattern  Library" })],
  );
  assert.deepEqual(shape(jobs), [
    { role: "eng", held: null, entries: [] },
    { role: null, held: null, entries: ["course"] },
  ]);
});
