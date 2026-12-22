import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { longWords, MARK } from "./pseudo-words.ts";

const english: unknown = JSON.parse(
  readFileSync(new URL("../../locales/en/app.json", import.meta.url), "utf8"),
);

/** Each message by its key, as `settings.title`. */
function flat(words: unknown, prefix = ""): [string, string][] {
  if (typeof words === "string") return [[prefix.slice(0, -1), words]];
  if (typeof words !== "object" || words === null) return [];
  return Object.entries(words).flatMap(([key, value]) => flat(value, `${prefix}${key}.`));
}

const values = (message: string) => message.match(/\{\{[^}]*\}\}/g) ?? [];

void test("every message grows and keeps its values", () => {
  const long = new Map(flat(longWords(english)));
  const same = flat(english).filter(([key, message]) => long.get(key) === message);
  for (const [key, message] of flat(english)) {
    const grown = long.get(key) ?? "";
    assert.deepEqual(values(grown), values(message), key);
    if (grown !== message) assert.ok(grown.endsWith(MARK) && grown.length > message.length, key);
  }
  assert.ok(same.some(([key]) => key === "product"));
  assert.ok(same.length < 40, `${same.length} messages stayed as they are`);
});

void test("a short message doubles, and a longer one grows by two fifths", () => {
  const long = longWords({ short: "Save path", line: "a".repeat(50) });
  assert.equal(long["short"], `Save path and a few${MARK}`);
  const { line } = long;
  assert.ok(typeof line === "string");
  assert.equal(line.length, 50 + 1 + 20 + 1);
});
