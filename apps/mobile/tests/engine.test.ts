// The phone's JavaScript engine lacks some methods that the tests' own has, so a call of one passes
// every other test and closes the app.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const SOURCE = join(import.meta.dirname, "../src");
const MISSING =
  /\.(?:toSorted|groupBy|isDisjointFrom|isSubsetOf|isSupersetOf|symmetricDifference|intersection|difference|union)\(/;

void test("no file of the phone app calls a method its engine lacks", () => {
  const files = readdirSync(SOURCE, { recursive: true, encoding: "utf8" }).filter((name) =>
    /\.tsx?$/.test(name),
  );
  assert.ok(files.length > 100);
  const calls = files.flatMap((name) => {
    const [call] = MISSING.exec(readFileSync(join(SOURCE, name), "utf8")) ?? [];
    return call === undefined ? [] : [`${name} calls ${call}`];
  });
  assert.deepEqual(calls, []);
});
