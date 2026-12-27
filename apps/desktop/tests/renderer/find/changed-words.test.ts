// The words of a search as the person changes them, a line for each (ARCHITECTURE §6.6). Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { linesOf, wishesIn } from "../../../src/renderer/find/changed-words.ts";
import { searchesWeb } from "../../../src/renderer/find/can-search.ts";
import { WISH_MAX, WISHES_MAX } from "../../../src/shared/find-jobs.ts";

const BEFORE = [
  { text: "Berlin, Leipzig or remote", on: true },
  { text: "From €70,000 a year", on: false },
  { text: "Maps", on: true },
];

void test("what the person looks for now stands on lines, and unchanged comes back the same", () => {
  assert.equal(linesOf(BEFORE), "Berlin, Leipzig or remote\nMaps");
  assert.deepEqual(wishesIn(linesOf(BEFORE), BEFORE), ["Berlin, Leipzig or remote", "Maps"]);
});

void test("a new line is parted at its commas, in Arabic too, and empty ones ask for nothing", () => {
  assert.deepEqual(wishesIn("\n Maps \r\nBerlin, no agencies\nخرائط، القاهرة\n\n", BEFORE), [
    "Maps",
    "Berlin",
    "no agencies",
    "خرائط",
    "القاهرة",
  ]);
  assert.deepEqual(wishesIn(" \n ", BEFORE), []);
});

void test("too many lines or too long a one says so", () => {
  const many = Array.from({ length: WISHES_MAX + 1 }, (_none, at) => `Wish ${String(at)}`);
  assert.equal(wishesIn(many.join("\n"), BEFORE), "most");
  assert.equal(wishesIn("x".repeat(WISH_MAX + 1), BEFORE), "tooLong");
});

void test("Codex, Claude Code and OpenCode can search the web, and no other", () => {
  assert.ok(searchesWeb({}));
  assert.ok(searchesWeb({ cliModel: "claude/opus" }));
  assert.ok(searchesWeb({ openCode: { source: "direct", model: "openai/sample" } }));
  for (const agent of ["grok/a", "kiro/a", "antigravity/a"])
    assert.ok(!searchesWeb({ cliModel: agent }));
  assert.ok(!searchesWeb({ piModel: "openai/sample" }));
});
