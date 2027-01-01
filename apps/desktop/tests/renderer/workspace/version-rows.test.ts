// The rows two versions of a CV share as they stand side by side (T3_FEATURES row 36).
import assert from "node:assert/strict";
import { test } from "node:test";
import { sharedRows } from "../../../src/renderer/workspace/version-rows.ts";

void test("a section of both versions stands on one row", () => {
  assert.deepEqual(sharedRows(["Summary", "Maps", "Skills"], ["Summary", "Maps", "Skills"]), {
    count: 3,
    first: [1, 2, 3],
    fork: [1, 2, 3],
  });
});

void test("a section only one version has leaves its row free in the other", () => {
  assert.deepEqual(sharedRows(["Summary", "Maps", "Skills"], ["Maps", "Talks", "Skills"]), {
    count: 4,
    first: [1, 2, 4],
    fork: [2, 3, 4],
  });
  assert.deepEqual(sharedRows([], ["Maps"]), { count: 1, first: [], fork: [1] });
});

void test("each version keeps its own order, also with one heading twice", () => {
  const [first, fork] = [
    ["Maps", "Skills", "Maps"],
    ["Skills", "Maps", "Maps"],
  ];
  const rows = sharedRows(first, fork);
  for (const side of [rows.first, rows.fork])
    assert.deepEqual(
      side,
      [...new Set(side)].toSorted((one, two) => one - two),
    );
  const headings = new Map(rows.first.map((row, at) => [row, first[at]]));
  const shared = rows.fork.flatMap((row, at) =>
    headings.has(row) ? [[headings.get(row), fork[at]]] : [],
  );
  assert.equal(shared.length, 2);
  for (const [one, two] of shared) assert.equal(one, two);
  assert.equal(Math.max(...rows.first, ...rows.fork), rows.count);
});
