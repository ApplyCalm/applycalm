import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { isUnclear, placeOf } from "../../src/acp/file-cards.ts";

const unclear = (platform: NodeJS.Platform, paths: readonly string[]) =>
  paths.filter((path) => isUnclear(path, platform));

void test("a path that can lead elsewhere than it seems is told apart on each system", () => {
  const elsewhere = ["studio:/work/a.txt", "local:~/a.txt", "studio:a.txt"];
  // No disk, OpenCode's own name for one, and a path Windows signs in to another computer for.
  const windows = ["D:a.txt", String.raw`\Users\a.txt`, "/c/a.txt", String.raw`\\studio\a.txt`];
  const fine = ["a.txt", "folder/a.txt", "~/a.txt", "../a.txt"];
  const disk = ["C:/Users/a.txt", String.raw`C:\Users\a.txt`, String.raw`~\a.txt`];
  assert.deepEqual(unclear("win32", [...elsewhere, ...windows, ...fine, ...disk]), [
    ...elsewhere,
    ...windows,
  ]);
  const posix = ["/home/a.txt", "/c/a:b.txt"];
  // OpenCode reads `~` before a backslash as the home on Windows alone.
  const odd = [...elsewhere, String.raw`~\a.txt`];
  assert.deepEqual(unclear("linux", [...odd, ...fine, ...posix]), odd);
});

void test("a path with white space or a quote at an end can lead to the file without it", () => {
  const cut = [" /a.txt", "/a.txt ", "/a.txt\n", "\u00A0/a.txt", '"/a.txt"', "'a.txt", "~/a.txt'"];
  const fine = ["/a b.txt", "/it's.txt", '/a "b".txt', "/ a.txt", "`/a.txt`", "\u201C/a.txt\u201D"];
  for (const platform of ["darwin", "linux"] as const)
    assert.deepEqual(unclear(platform, [...cut, ...fine]), cut);
  assert.deepEqual(unclear("win32", ['"C:/a.txt"', "C:/a.txt ", "C:/a b.txt"]), [
    '"C:/a.txt"',
    "C:/a.txt ",
  ]);
});

void test("a path from the home leads to no known place while that home is no full path", () => {
  const cwd = join("/made-up", "run");
  for (const home of ["", "made-up"])
    for (const path of ["~", "~/a.txt"]) assert.equal(placeOf(path, { cwd, home }), undefined);
  assert.equal(placeOf("~/a.txt", { home: "/made-up" }), join("/made-up", "a.txt"));
  assert.equal(placeOf("~", { home: "/made-up" }), join("/made-up"));
});
