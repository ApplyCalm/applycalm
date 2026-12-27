import assert from "node:assert/strict";
import { test } from "node:test";
import { isolated, joined } from "../src/isolated.ts";

const marks = (text: string) => Array.from(text, (letter) => letter.codePointAt(0)?.toString(16));

void test("a name keeps its own direction in a line", () => {
  assert.deepEqual(marks(isolated("a")), ["2068", "61", "2069"]);
});

void test("names stand in the order of the app's language, whatever their own", () => {
  const names = `${isolated("Proposed")} · ${isolated("رنا")}`;
  // The iPhone skips isolated names when it looks for a line's direction, so a mark gives it.
  assert.equal(joined(["Proposed", "رنا"], "ar"), `\u200f${names}`);
  assert.equal(joined(["Proposed", "رنا"], "en"), `\u200e${names}`);
});

void test("no names make an empty line, with no mark that hides that it is empty", () => {
  assert.equal(joined([], "en"), "");
  assert.equal(joined([], "ar"), "");
});
