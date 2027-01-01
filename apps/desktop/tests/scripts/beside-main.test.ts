// What every build of the app keeps beside its main process, the dev build's too. Bun reads the
// playbooks' YAML, so this test runs under `bun test`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { writeBesideMain } from "../../scripts/beside-main.ts";
import { CV_FACES } from "../../src/main/cv-fonts.ts";

const FACES = CV_FACES.map(({ file }) => file).toSorted();

void test("a build gets the CV's fonts, the pictures of the icon and the playbooks", () => {
  const out = mkdtempSync(join(tmpdir(), "beside-main-"));
  try {
    // A picture and a font that went since the build before.
    for (const [folder, file] of [
      ["tray", "gone.png"],
      ["fonts", "gone.woff2"],
    ] as const) {
      mkdirSync(join(out, folder));
      writeFileSync(join(out, folder, file), "");
    }
    writeBesideMain(out);
    assert.deepEqual(readdirSync(out).toSorted(), ["fonts", "playbooks.json", "tray"]);
    const pictures = ["tray.ico", "tray.png", "trayTemplate.png", "trayTemplate@2x.png"];
    assert.deepEqual(readdirSync(join(out, "tray")).toSorted(), pictures);
    assert.deepEqual(readdirSync(join(out, "fonts")).toSorted(), FACES);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("a run of its own writes them, so the dev build takes the list of fonts as it is by then", () => {
  const out = mkdtempSync(join(tmpdir(), "beside-main-"));
  const script = fileURLToPath(new URL("../../scripts/beside-main.ts", import.meta.url));
  try {
    const { status } = spawnSync(process.execPath, [script, out], { stdio: "inherit" });
    assert.equal(status, 0);
    assert.deepEqual(readdirSync(out).toSorted(), ["fonts", "playbooks.json", "tray"]);
    assert.deepEqual(readdirSync(join(out, "fonts")).toSorted(), FACES);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
