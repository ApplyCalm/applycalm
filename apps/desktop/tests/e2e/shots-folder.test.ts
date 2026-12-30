import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";

const WRITES = /freshFolder\(\s*["'`]shots["'`]|e2e\/shots\b|["']e2e["'],\s*["']shots["']/;

void test("only the visual pass writes in its folder of pictures, which it empties", () => {
  const files = readdirSync(import.meta.dirname).filter(
    (name) => name.endsWith(".ts") && name !== basename(import.meta.filename),
  );
  const writers = files.filter((name) =>
    WRITES.test(readFileSync(join(import.meta.dirname, name), "utf8")),
  );
  assert.deepEqual(writers, ["measured.e2e.ts"]);
});
