// What the card of a file change says it writes, in one text (ARCHITECTURE §3.3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { changedText } from "../../../src/renderer/workspace/approval-changes.ts";

const add = { change: "add", path: "/run/a.md", diff: "+Hello" } as const;

void test("the change of one file is its diff, as the list above it names the file", () => {
  assert.equal(changedText([add]), "+Hello");
});

void test("each of several changes comes under its path, also one with no text", () => {
  const changes = [
    add,
    { change: "update", path: "/run/b.md", movedTo: "/run/c.md", diff: "" },
    { change: "delete", path: "/run/d.md", diff: "-Gone\n-/run/e.md" },
  ] as const;
  const text = "/run/a.md\n+Hello\n\n/run/b.md\n\n/run/d.md\n-Gone\n-/run/e.md";
  assert.equal(changedText(changes), text);
});

void test("a path cannot start a line of its own, and names what a screen would not draw", () => {
  const path = "/run/a.md\n+Hello\u202E";
  assert.equal(
    changedText([add, { ...add, path }]),
    "/run/a.md\n+Hello\n\n/run/a.md\\n+HelloU+202E\n+Hello",
  );
});

void test("changes that write no text say nothing", () => {
  assert.equal(
    changedText([
      { ...add, diff: "" },
      { ...add, path: "/run/b.md", diff: "" },
    ]),
    undefined,
  );
});
