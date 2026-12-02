import assert from "node:assert/strict";
import { test } from "node:test";
import { PROFILE } from "../../../../src/renderer/preview/data/profile.ts";

// An entry under no job is one of the profile's entries too, as on the live page.
const entries = [...PROFILE.jobs.flatMap((job) => job.entries), ...PROFILE.others];
const used = entries.flatMap((entry) => entry.skills);

void test("every skill the profile lists comes from one of its entries", () => {
  assert.deepEqual(
    PROFILE.skills.filter((skill) => !used.includes(skill)),
    [],
  );
});

void test("every skill an entry names is in the profile's list", () => {
  assert.deepEqual(
    used.filter((skill) => !PROFILE.skills.includes(skill)),
    [],
  );
});
