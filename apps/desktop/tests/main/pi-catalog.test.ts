import assert from "node:assert/strict";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { knownProviders } from "../../src/main/known-providers.ts";
import { piCatalog } from "../../src/main/pi-catalog.ts";
import { toolsOf } from "./tools-of.ts";

void test(
  "a retired Pi read cannot finish a newer catalog check",
  { timeout: 30_000 },
  async () => {
    const home = mkdtempSync(join(tmpdir(), "pi-catalog-"));
    const catalog = piCatalog();
    const stop = new AbortController();
    const services = {
      searchRoots: { home, platform: process.platform, appDirs: [], pathDirs: [home] },
      tools: toolsOf({}),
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

void test(
  "a Pi read that a scan or a newer read cuts short answers all the same",
  { timeout: 30_000 },
  async () => {
    const home = mkdtempSync(join(tmpdir(), "pi-renewed-"));
    const catalog = piCatalog();
    const stop = new AbortController();
    const services = {
      searchRoots: { home, platform: process.platform, appDirs: [], pathDirs: [home] },
      tools: toolsOf({}),
      runsDir: home,
      piKeys: { OPENAI_API_KEY: "synthetic" },
    };
    try {
      const program = plantPi(home);
      writeFileSync(program + ".ts.stall", "");
      const first = catalog.read(services, stop.signal, "refresh");
      await waitForCue(home, "pi.ts.waiting", 10_000);
      rmSync(program + ".ts.stall");
      catalog.renew();
      const models = await first;
      assert.equal(models[0]?.id, "openai/sample");
      assert.ok(catalog.levels()?.get("openai/sample")?.includes("high"));
      // Two pages ask at once. The newer read answers both, and neither starts the other again.
      const [older, newer] = await Promise.all([
        catalog.read(services, stop.signal, "refresh"),
        catalog.read(services, stop.signal, "refresh"),
      ]);
      assert.deepEqual(older, models);
      assert.deepEqual(newer, models);
    } finally {
      stop.abort();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

void test(
  "a Pi read cut short does not begin again once its page is gone",
  { timeout: 20_000 },
  async () => {
    const home = mkdtempSync(join(tmpdir(), "pi-gone-"));
    const catalog = piCatalog();
    const stop = new AbortController();
    const services = {
      searchRoots: { home, platform: process.platform, appDirs: [], pathDirs: [home] },
      tools: toolsOf({}),
      runsDir: home,
      piKeys: { OPENAI_API_KEY: "synthetic" },
    };
    try {
      const program = plantPi(home);
      writeFileSync(program + ".ts.stall", "");
      const read = assert.rejects(catalog.read(services, stop.signal, "refresh"));
      await waitForCue(home, "pi.ts.waiting", 10_000);
      rmSync(program + ".ts.stall");
      catalog.renew();
      catalog.retire();
      await read;
      assert.equal(catalog.levels(), undefined);
    } finally {
      stop.abort();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

void test(
  "Pi's last list is kept through a check cut short, and until one fails",
  { timeout: 30_000 },
  async () => {
    const home = mkdtempSync(join(tmpdir(), "pi-known-"));
    const stop = new AbortController();
    const known = knownProviders({
      file: join(home, "known.json"),
      stampOf: () => ({ tool: null, changed: 0, size: 0, home }),
      failed: (error) => assert.fail(String(error)),
      quitting: stop.signal,
    });
    const catalog = piCatalog(known);
    const services = {
      searchRoots: { home, platform: process.platform, appDirs: [], pathDirs: [home] },
      tools: toolsOf({}),
      runsDir: home,
      piKeys: { OPENAI_API_KEY: "synthetic" },
    };
    try {
      const program = plantPi(home);
      const models = await catalog.read(services, stop.signal, "refresh");
      assert.deepEqual(known.now(), [{ kind: "pi", models }]);
      writeFileSync(program + ".ts.stall", "");
      const cut = assert.rejects(catalog.read(services, stop.signal, "refresh"));
      await waitForCue(home, "pi.ts.waiting", 10_000);
      catalog.retire();
      await cut;
      assert.deepEqual(known.now(), [{ kind: "pi", models }]);
      writeFileSync(program, "#!/bin/sh\nexit 1\n");
      await assert.rejects(catalog.read(services, stop.signal, "refresh"));
      assert.deepEqual(known.now(), []);
    } finally {
      stop.abort();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

void test("Pi's last list goes once a saved value can no longer be read", async () => {
  const home = mkdtempSync(join(tmpdir(), "pi-locked-"));
  const stop = new AbortController();
  const known = knownProviders({
    file: join(home, "known.json"),
    stampOf: () => ({ tool: null, changed: 0, size: 0, home }),
    failed: (error) => assert.fail(String(error)),
    quitting: stop.signal,
  });
  try {
    plantPi(home);
    known.asking("pi")({ kind: "pi", models: [] });
    const variables = [{ name: "OPENAI_API_KEY", sensitive: true }];
    const services = {
      searchRoots: { home, platform: process.platform, appDirs: [], pathDirs: [home] },
      tools: toolsOf({}, () => ({
        language: "en",
        appearance: "system",
        tools: { pi: { variables } },
      })),
      runsDir: home,
      piKeys: {},
    };
    const catalog = piCatalog(known);
    await assert.rejects(catalog.read(services, stop.signal, "refresh"), /can't be read/);
    assert.deepEqual(known.now(), []);
    assert.deepEqual([...(catalog.levels() ?? [["none", []]])], []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
