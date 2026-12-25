import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changed,
  holds,
  issueOf,
  isShut,
  kept,
  newRow,
  rowsOf,
  sameVariables,
  savedBy,
} from "../../../../src/renderer/settings/providers/variable-rows.ts";

const PLAIN = { name: "SAMPLE_URL", sensitive: false, value: "https://one.example" } as const;
const LOCKED = { name: "SAMPLE_KEY", sensitive: true } as const;

void test("a saved variable keeps its row, and a locked one says its value is kept", () => {
  const rows = rowsOf([PLAIN, LOCKED]);
  assert.deepEqual(
    rows.map(({ id: _id, ...row }) => row),
    [{ ...PLAIN }, { ...LOCKED, value: "", savedAs: LOCKED.name }],
  );
  assert.deepEqual(savedBy(rows), [PLAIN, LOCKED]);
  assert.ok(holds(rows, [PLAIN, LOCKED]));
  assert.deepEqual(rows.map(isShut), [false, true]);
  const again = rowsOf([LOCKED], rows);
  assert.equal(again[0]?.id, rows[1]?.id);
});

void test("a new row is locked, and saves nothing until it has a name and a value", () => {
  const row = newRow();
  assert.equal(row.sensitive, true);
  const [first] = rowsOf([PLAIN]);
  assert.ok(first);
  assert.deepEqual(savedBy([first, row]), [PLAIN]);
  const named = changed(row, { name: "SAMPLE_KEY" });
  assert.equal(issueOf(named, [first, named]), undefined);
  assert.deepEqual(savedBy([first, named]), [PLAIN]);
  const whole = changed(named, { value: "made-up" });
  assert.deepEqual(savedBy([first, whole]), [PLAIN, { ...LOCKED, value: "made-up" }]);
  // A plain variable may be empty, as in a shell.
  const plain = changed(named, { sensitive: false });
  assert.deepEqual(savedBy([plain]), [{ name: "SAMPLE_KEY", sensitive: false, value: "" }]);
});

void test("a name that is no variable, or that another row has, holds every row back", () => {
  const [first] = rowsOf([PLAIN]);
  assert.ok(first);
  const wrong = changed(newRow(), { name: "1-SAMPLE" });
  assert.equal(issueOf(wrong, [first, wrong]), "name");
  assert.equal(savedBy([first, wrong]), undefined);
  const nameless = changed(newRow(), { value: "made-up" });
  assert.equal(issueOf(nameless, [first, nameless]), "name");
  const twice = changed(newRow(), { name: PLAIN.name, value: "made-up" });
  assert.equal(issueOf(first, [first, twice]), undefined);
  assert.equal(issueOf(twice, [first, twice]), "twice");
  assert.equal(savedBy([first, twice]), undefined);
});

void test("a value typed once is sent once, and can then be renamed or unlocked", () => {
  const typed = changed(newRow(), { name: "SAMPLE_KEY", value: "made-up" });
  const sent = savedBy([typed]);
  assert.ok(sent);
  assert.ok(!holds([typed], [LOCKED]));
  const [saved] = kept([typed], sent);
  assert.ok(saved);
  assert.equal(isShut(saved), false);
  assert.ok(holds([saved], [LOCKED]));
  assert.deepEqual(savedBy([saved]), [LOCKED]);
  const renamed = changed(saved, { name: "SAMPLE_TOKEN" });
  assert.deepEqual(savedBy([renamed]), [
    { name: "SAMPLE_TOKEN", sensitive: true, value: "made-up" },
  ]);
  const unlocked = changed(saved, { sensitive: false });
  assert.deepEqual(savedBy([unlocked]), [{ ...PLAIN, name: "SAMPLE_KEY", value: "made-up" }]);
  // Unlocking took the encrypted one away, so locking it again sends it anew.
  assert.deepEqual(savedBy([changed(unlocked, { sensitive: true })]), sent);
  // A value typed while the last one is on its way is still to be sent.
  const newer = changed(typed, { value: "made-up two" });
  assert.deepEqual(kept([newer], sent), [newer]);
  assert.equal(savedBy([changed(saved, { value: "next" })])?.[0]?.value, "next");
});

void test("two lists are the same by what the settings say of them", () => {
  assert.ok(sameVariables([PLAIN, LOCKED], [PLAIN, LOCKED]));
  assert.ok(!sameVariables([PLAIN], [{ ...PLAIN, value: "https://two.example" }]));
  assert.ok(!sameVariables([PLAIN], []));
});
