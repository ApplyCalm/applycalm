// Who can reach the phone's way in to a tab (ARCHITECTURE §8): its files count an input as the
// person's press, so nothing the harness can call may name them. What it does with each input is
// tested on real tabs in apps/desktop/tests/e2e.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "../../..");
const WAY_IN =
  /["/]remote-(press|frames|scrolls|fields)(\.ts)?"|countsOnceHeard|remotePress|phoneAnswersBox/;

void test("only the browser engine and the phone's seat name the phone's way in to a tab", () => {
  const sources = globSync("{apps,packages}/*/src/**/*.{ts,tsx}", { cwd: ROOT }).map((file) =>
    file.replaceAll(sep, "/"),
  );
  assert.ok(sources.some((file) => file.startsWith("packages/harness-bridge/src/tools/")));
  const naming = sources.filter((file) => WAY_IN.test(readFileSync(join(ROOT, file), "utf8")));
  assert.deepEqual(naming.toSorted(), [
    "apps/desktop/src/main/phone-seat.ts",
    "packages/browser-engine/src/boxes.ts",
    "packages/browser-engine/src/presses.ts",
    "packages/browser-engine/src/remote-fields.ts",
    "packages/browser-engine/src/remote-press.ts",
    "packages/browser-engine/src/remote-scrolls.ts",
    "packages/browser-engine/src/tab.ts",
  ]);
});
