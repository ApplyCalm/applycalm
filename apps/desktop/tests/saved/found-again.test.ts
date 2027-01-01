// How the script that stands in for an agent knows a question again in a later read of its step, on
// made-up reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { foundAgain, placesIn, withNew } from "./fill-any.ts";

const tree = (...lines: readonly string[]) => ["- form:", ...lines.map((one) => `  ${one}`)];
const rowsIn = (...lines: readonly string[]) =>
  placesIn(tree(...lines).join("\n")).map((place) => ({ place }));

void test("a field that went leaves its answer to no other one of its name", () => {
  const [work, home] = ['- textbox "Email" [ref=e1]', '- textbox "Email" [ref=e2]'];
  const rows = placesIn(tree(work, home).join("\n"));
  const refsIn = (...lines: readonly string[]) =>
    foundAgain(rows, tree(...lines).join("\n")).map((place) => place?.one.controls[0].ref);
  assert.deepEqual(refsIn(work, home), ["e1", "e2"]);
  assert.deepEqual(refsIn(home), [undefined, "e2"]);
  assert.deepEqual(refsIn('- textbox "Email" [ref=e8]', '- textbox "Email" [ref=e9]'), [
    "e8",
    "e9",
  ]);
  // The second was not answered yet, and is no first one drawn anew.
  assert.deepEqual(foundAgain(rows.slice(0, 1), tree(home).join("\n")), [undefined]);
  // One drawn above them moves both, and is a question of its own.
  const [next] = foundAgain(rows, tree('- textbox "Email" [ref=e7]', work, home).join("\n"));
  assert.equal(next?.key, "Email textbox 1");
  assert.equal(next.one.controls[0].ref, "e1");
});

/** A part of a form with its heading's button, and its one field while it is open. */
const part = (name: string, head: number, field?: string) => [
  `- heading [level=2] [ref=e${head}]:`,
  `  - button "${name}" ${field === undefined ? "" : "[expanded] "}[ref=e${head + 1}]`,
  ...(field === undefined ? [] : [`- textbox "Employer" [ref=${field}]`]),
];

void test("a field of a part that closed is no field of another part", () => {
  const rows = placesIn(tree(...part("Now", 10, "e1"), ...part("Before", 20)).join("\n"));
  const refIn = (...lines: readonly string[]) =>
    foundAgain(rows, tree(...lines).join("\n"))[0]?.one.controls[0].ref;
  assert.equal(refIn(...part("Now", 10), ...part("Before", 20, "e2")), undefined);
  // Its own part is still open, and draws it anew.
  assert.equal(refIn(...part("Now", 10, "e3"), ...part("Before", 20)), "e3");
});

void test("a field that its page drew anew and that was filled again counts once", () => {
  const [employer, start] = ['- textbox "Employer" [ref=e5]', '- textbox "Start" [ref=e6]'];
  const names = withNew(rowsIn(employer), rowsIn(employer, start)).map(({ place }) => place.key);
  assert.deepEqual(names, ["Employer textbox 0", "Start textbox 0"]);
});
