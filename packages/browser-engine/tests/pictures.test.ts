// Who can reach the pictures of a tab (ARCHITECTURE §8): one may show what the person typed, so
// nothing the harness can call may name them, and their file writes nothing down. The owner let
// the recorder and the small view take them on 2026-12-25.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "../../..");
const OWN = "packages/browser-engine/src/pictures.ts";
const PICTURES = /browser-engine\/(src\/)?pictures\b|\bwatchTab\b|\bTabPicture\b/;
const textOf = (file: string) => readFileSync(join(ROOT, file), "utf8");

void test("only the phone's live tab, the recorder and the small view name the pictures of a tab, and no tool of the agent's does", () => {
  const sources = globSync("{apps,packages}/*/src/**/*.{ts,tsx}", { cwd: ROOT }).map((file) =>
    file.replaceAll(sep, "/"),
  );
  assert.ok(sources.some((file) => file.startsWith("packages/harness-bridge/src/tools/")));
  assert.deepEqual(sources.filter((file) => PICTURES.test(textOf(file))).toSorted(), [
    "apps/desktop/src/main/floating-tab.ts",
    "apps/desktop/src/main/phone-live.ts",
    "apps/desktop/src/main/phone-seat.ts",
    "apps/desktop/src/main/phones-ipc.ts",
    "apps/desktop/src/main/tab-recorder.ts",
    OWN,
  ]);
});

void test("the pictures' file reaches no disk and no log", () => {
  const imports = [...textOf(OWN).matchAll(/from "([^"]+)"/g)].map(([, name]) => name);
  assert.deepEqual(imports, ["effect", "electron", "./drawings.ts", "./look.ts"]);
  assert.doesNotMatch(textOf(OWN), /\bconsole\b|\bprocess\.|import\(|Effect\.log/);
});
