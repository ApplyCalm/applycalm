import assert from "node:assert/strict";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { piCatalog } from "../../src/main/pi-catalog.ts";

void test(
  "a retired Pi read cannot finish a newer catalog check",
  { timeout: 30_000 },
  async () => {
    const home = mkdtempSync(join(tmpdir(), "pi-catalog-"));
    const catalog = piCatalog();
    const stop = new AbortController();
    const services = {
      searchRoots: { home, platform: process.platform, appDirs: [], pathDirs: [home] },
      runsDir: home,
      piKeys: { OPENAI_API_KEY: "synthetic" },
    };
    try {
      const program = plantPi(home);
      writeFileSync(program + ".ts.stall", "");
      const old = assert.rejects(catalog.read(services, stop.signal, "refresh"));
      await waitForCue(home, "pi.ts.waiting", 10_000);
      await catalog.read(services, stop.signal, "retire");
      await old;
      assert.equal(catalog.levels(), undefined);
      renameSync(program + ".ts.stall", program + ".ready");
      await catalog.read(services, stop.signal, "refresh");
      assert.ok(catalog.levels()?.get("openai/sample")?.includes("high"));
      catalog.retire();
      assert.equal(catalog.levels(), undefined);
    } finally {
      stop.abort();
      rmSync(home, { recursive: true, force: true });
    }
  },
);
