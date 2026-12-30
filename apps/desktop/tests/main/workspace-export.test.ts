import assert from "node:assert/strict";
import { test } from "node:test";
import { stamp, stampedAt } from "../../src/main/workspace-export.ts";

void test("a copy's folder says when it was made, until a person renames it", () => {
  const made = new Date(Date.UTC(2026, 11, 22, 22, 28, 38));
  const named = [
    `applycalm-workspace-${stamp(made)}-aB3xYz`,
    `workspace-before-restore-${stamp(made)}`,
  ];
  for (const name of named) assert.deepEqual(stampedAt(`/Users/sample/Documents/${name}`), made);
  const leap = "applycalm-workspace-20280229-101530-sample";
  assert.deepEqual(stampedAt(`/Users/sample/${leap}`), new Date("2028-02-29T10:15:30Z"));
  // The last three name no time there is, which a date reads as one a day or more later.
  for (const name of [
    "My old workspace",
    "backup-20269922-222838",
    "applycalm-workspace-20260230-101530-sample",
    "applycalm-workspace-20260229-101530-sample",
    "applycalm-workspace-20261231-240000-sample",
  ])
    assert.equal(stampedAt(`/Users/sample/${named[0]}/${name}`), undefined);
});
