import assert from "node:assert/strict";
import { test } from "node:test";
import { named } from "../../../src/renderer/frame/names.ts";

const state = (applicationId: string, name: string | null) => ({
  applicationId,
  name,
  pinned: false,
  snoozedUntil: null,
  settledAt: null,
  searchId: null,
});
const ROWS = [
  { id: "1", role: "Garden Planner", company: "Orchard Lane" },
  { id: "2", role: null, company: "" },
  { id: "3", role: "Map Editor", company: "Kestrel Maps" },
];

void test("a renamed application goes by its name, and its employer stays", () => {
  const rows = named(ROWS, [
    state("1", "The one near home"),
    state("2", "Call back"),
    state("3", null),
  ]);
  assert.deepEqual(rows, [
    { id: "1", role: "The one near home", company: "Orchard Lane" },
    { id: "2", role: "Call back", company: "" },
    ROWS[2],
  ]);
});

void test("the same list comes back while none of its applications is renamed", () => {
  assert.equal(named(ROWS, [state("3", null), state("9", "Another")]), ROWS);
  assert.equal(named(ROWS), ROWS);
});
