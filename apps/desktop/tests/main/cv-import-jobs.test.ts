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
