import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseFavorites,
  saveFavorites,
  withoutFavorite,
} from "../../../src/renderer/workspace/model-favorites.ts";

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

void test("a removed favorite goes alone, and one of another provider stays", () => {
  const [one, other] = [
    { source: "pi", model: "local/sol" },
    { source: "openCode", model: "local/sol" },
  ] as const;
  assert.deepEqual(withoutFavorite([one, other], one), [other]);
  assert.deepEqual(withoutFavorite([other], one), [other]);
});

void test("a list that cannot be saved stays as it is by now, not as the page last drew it", (t) => {
  const [one, other] = [
    { source: "pi", model: "local/sol" },
    { source: "openCode", model: "local/sol" },
  ] as const;
  const kept = new Map([["applycalm.model.favorites", JSON.stringify([one])]]);
  let full = false;
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error("The storage is full");
      kept.set(key, value);
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  t.after(() => Reflect.deleteProperty(globalThis, "localStorage"));
  assert.deepEqual(
    saveFavorites((now) => [...now, other]),
    { entries: [one, other], error: false },
  );
  full = true;
  assert.deepEqual(
    saveFavorites((now) => withoutFavorite(now, one)),
    { entries: [one, other], error: true },
  );
});
