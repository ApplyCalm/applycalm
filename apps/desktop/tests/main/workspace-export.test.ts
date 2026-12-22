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
  for (const name of ["My old workspace", "backup-20269922-222838"])
    assert.equal(stampedAt(`/Users/sample/${named[0]}/${name}`), undefined);
});
