// How the script that stands in for an agent opens the parts of a form, on made-up reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nextPart, type Opened, partsIn } from "./any-parts.ts";

/** A read whose headings hold a button each, as `name` and, where the part is open, `name*`. */
const read = (from: number, ...names: readonly string[]): string =>
  names
    .flatMap((name, at) => [
      `- heading [level=2] [ref=e${from + 2 * at}]:`,
      `  - button ${JSON.stringify(name.replace("*", ""))} ${name.endsWith("*") ? "[expanded] " : ""}[ref=e${from + 2 * at + 1}]`,
    ])
    .join("\n");
const fresh = (): Opened => ({ keys: new Set(), presses: 0 });
const nameOf = (tree: string, opened: Opened) => nextPart(partsIn(tree), opened)?.name;

void test("each closed part is opened once, in the page's order, and one open at the start never", () => {
  const opened = fresh();
  assert.equal(nameOf(read(1, "You*", "Work", "Questions"), opened), "Work");
  // One part is open at a time, so the first closes as the second opens.
  assert.equal(nameOf(read(1, "You", "Work*", "Questions"), opened), "Questions");
  assert.equal(nameOf(read(1, "You", "Work", "Questions*"), opened), undefined);
});

void test("a part that its page draws anew is known by its name and its place", () => {
  const opened = fresh();
  assert.equal(nameOf(read(1, "Job", "Job"), opened), "Job");
  assert.equal(nameOf(read(11, "Job", "Job"), opened), "Job");
  assert.equal(nameOf(read(21, "Job", "Job"), opened), undefined);
});

void test("a page that names its parts anew at each press ends after as many presses as it has parts", () => {
  const opened = fresh();
  const names = Array.from({ length: 5 }, (_, at) =>
    nameOf(read(1, `Part ${at}`, `More ${at}`), opened),
  );
  assert.deepEqual(names, ["Part 0", "Part 1", undefined, undefined, undefined]);
});
