// What every build of the app keeps beside its main process, the dev build's too. Bun reads the
// playbooks' YAML, so this test runs under `bun test`.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBesideMain } from "../../scripts/beside-main.ts";
import { CV_FACES } from "../../src/main/cv-fonts.ts";

void test("a build gets the CV's fonts, the pictures of the icon and the playbooks", () => {
  const out = mkdtempSync(join(tmpdir(), "beside-main-"));
  try {
    writeBesideMain(out);
    assert.deepEqual(readdirSync(out).toSorted(), ["fonts", "playbooks.json", "tray"]);
    const pictures = ["tray.ico", "tray.png", "trayTemplate.png", "trayTemplate@2x.png"];
    assert.deepEqual(readdirSync(join(out, "tray")).toSorted(), pictures);
    const faces = CV_FACES.map(({ file }) => file).toSorted();
    assert.deepEqual(readdirSync(join(out, "fonts")).toSorted(), faces);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
