// How the sidebar keeps the applications for one job together (docs/T3_FEATURES.md §2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepTogether, originNames } from "../../../src/renderer/frame/families.ts";

const ids = (rows: readonly { readonly id: string }[]) => rows.map(({ id }) => id);

void test("a fork stands right after the application it came from, where the newest of them was", () => {
  const rows = [
    { id: "12", family: "3", cameFrom: "3" },
    { id: "9" },
    { id: "3", family: "3" },
    { id: "10", family: "3", cameFrom: "3" },
    { id: "2" },
  ];
  assert.deepEqual(ids(keepTogether(rows)), ["3", "10", "12", "9", "2"]);
});

void test("rows that belong to no family keep their order", () => {
  const rows = [{ id: "7" }, { id: "1" }, { id: "4" }];
  assert.deepEqual(keepTogether(rows), rows);
});

void test("a fork is marked with the name of the application it came from, or without one when no list shows it", () => {
  const names = originNames([
    { id: "3", family: "3", role: "Frontend Engineer" },
    { id: "10", family: "3", cameFrom: "3", role: "Frontend Engineer (2)" },
    { id: "11", family: "3", cameFrom: "8", role: "Frontend Engineer (3)" },
    { id: "12", fork: true, role: "Frontend Engineer (4)" },
  ]);
  assert.deepEqual(
    [...names],
    [
      ["10", "Frontend Engineer"],
      ["11", undefined],
      // The one it came from was deleted.
      ["12", null],
    ],
  );
});
