import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { endOf, WATCHED } from "../../scripts/dev-run.ts";

const src = fileURLToPath(new URL("../../src/", import.meta.url));
const packages = fileURLToPath(new URL("../../../../packages/", import.meta.url));

void test("the dev app starts again on a save in any package its main process runs", () => {
  const imported = ["main", "preload", "shared", "pdf-page"].flatMap((folder) =>
    readdirSync(join(src, folder), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) => [
        ...readFileSync(join(src, folder, file), "utf8").matchAll(/"@applycalm\/([a-z-]+)/g),
      ]),
  );
  const names = new Set(imported.map(([, name]) => name ?? ""));
  assert.ok(names.has("harness-bridge"));
  for (const name of names) assert.ok(WATCHED.includes(join(packages, name, "src")), name);
  for (const folder of WATCHED) assert.ok(existsSync(folder), folder);
});

void test("a dev run ends as its app did", () => {
  assert.equal(endOf(0, null), 0);
  assert.equal(endOf(3, null), 3);
  // A signal ended the app, so it has no code of its own.
  assert.equal(endOf(null, "SIGKILL"), 1);
});
