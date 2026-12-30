// How many filled forms the app keeps open on computers of different memory (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { mostKept } from "../../src/main/kept-limit.ts";

const GIGABYTE = 1024 ** 3;

void test("more memory keeps more filled forms open, never fewer than five or more than a hundred", () => {
  const sizes = [1, 2, 4, 8, 16, 32, 64, 512];
  assert.deepEqual(
    sizes.map((size) => mostKept(size * GIGABYTE)),
    [5, 5, 6, 13, 27, 54, 100, 100],
  );
});
