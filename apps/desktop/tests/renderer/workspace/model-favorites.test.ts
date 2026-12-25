import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFavorites } from "../../../src/renderer/workspace/model-favorites.ts";

void test("favourites distinguish providers with identical model names", () => {
  const items = ["openCode", "pi", "codex"].map((source) => ({ source, model: "local/sol" }));
  assert.deepEqual(parseFavorites(JSON.stringify(items)), items);
  assert.deepEqual(parseFavorites(null), []);
});

void test("malformed or unsafe saved identifiers leave the list unreadable", () => {
  for (const model of ["", "a\nb", "a".repeat(201)]) {
    assert.equal(parseFavorites(JSON.stringify([{ source: "pi", model }])), undefined);
  }
  assert.equal(parseFavorites("{"), undefined);
});

void test("a model of an added setup can be a favorite", () => {
  const one = { source: "claude-00000000-0000-4000-8000-000000000001", model: "claude/opus" };
  assert.deepEqual(parseFavorites(JSON.stringify([one])), [one]);
  assert.equal(parseFavorites(JSON.stringify([{ ...one, source: "claude-work" }])), undefined);
});
