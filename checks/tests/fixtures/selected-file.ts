import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { test } from "node:test";

const file = relative(process.cwd(), import.meta.filename)
  .split(sep)
  .join("/");
void test(file, () => {
  assert.doesNotMatch(file, /^dist\//);
  appendFileSync("ran", `${file}\n`);
});
