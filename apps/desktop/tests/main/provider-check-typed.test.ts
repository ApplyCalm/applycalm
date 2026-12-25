// A version check of a tool the person set up in Settings, on a stand-in for it.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PROVIDERS } from "../../src/main/provider-catalog.ts";
import { checkProvider, savedTool } from "../../src/main/provider-check.ts";
import { toolsOf } from "./tools-of.ts";

void test("a version check starts the tool in the folder the person set", async () => {
  const home = mkdtempSync(join(tmpdir(), "version-folder-"));
  try {
    const bin = join(home, "bin");
    mkdirSync(bin);
    const says = 'test "$GROK_HOME" = /mine && test "$SAMPLE" = one && echo 2.1.4';
    writeFileSync(join(bin, "grok"), `#!/bin/sh\n${says}\n`, { mode: 0o755 });
    const env = { PATH: "/usr/bin:/bin" };
    const variables = [{ name: "SAMPLE", sensitive: false, value: "one" }];
    const tools = toolsOf(env, () => ({
      language: "en",
      appearance: "system",
      tools: { grok: { home: "/mine", variables } },
    }));
    const roots = { pathDirs: [bin], home, appDirs: [], platform: process.platform };
    const found = await checkProvider(PROVIDERS.grok, roots, env, savedTool(tools, "grok"));
    assert.equal(found.version, "2.1.4");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
