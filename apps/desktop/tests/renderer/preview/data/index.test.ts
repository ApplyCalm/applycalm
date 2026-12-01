import assert from "node:assert/strict";
import { test } from "node:test";
import { APPLICATIONS, SETTLED, WORKING_ON } from "../../../../src/renderer/preview/data/index.ts";
import { OTHERS } from "../../../../src/renderer/preview/data/others.ts";

const ids = (rows: readonly { readonly id: string }[]) => rows.map((row) => row.id);
const SENT = new Set(["applied", "interview", "offer"]);

void test("an application whose posting closed before it was sent leaves Working on", () => {
  assert.deepEqual(
    ids(WORKING_ON.filter((application) => application.postingClosed !== undefined)),
    [],
  );
  assert.ok(SETTLED.length > 0, "no application settled");
  assert.deepEqual(
    ids(SETTLED.filter((application) => application.postingClosed === undefined)),
    [],
  );
});

void test("the list holds every application once, settled ones too", () => {
  const all = [...WORKING_ON, ...SETTLED, ...OTHERS];
  assert.deepEqual(ids(APPLICATIONS).toSorted(), ids(all).toSorted());
  assert.equal(new Set(ids(APPLICATIONS)).size, APPLICATIONS.length);
});

void test("a posting closes after its job was saved, and a sent application keeps its status", () => {
  const closed = OTHERS.filter((kept) => kept.postingClosed !== undefined);
  assert.ok(
    closed.some((kept) => SENT.has(kept.status)),
    "no sent application's posting closed",
  );
  assert.ok(
    closed.some((kept) => !SENT.has(kept.status)),
    "no unsent application's posting closed",
  );
  for (const kept of closed) {
    const saved = kept.events[0]?.at ?? kept.changed;
    assert.ok((kept.postingClosed ?? saved) > saved, kept.id);
  }
});
