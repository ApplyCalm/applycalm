// The check after a sign-in that found no answer, on a stand-in for the tool that opens no page.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { cliCatalog } from "../../src/main/cli-catalog.ts";
import { runCounts } from "../../src/main/cli-runs.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import { providerSignIns } from "../../src/main/provider-sign-ins.ts";
import { CLOSED } from "../../src/main/vendor-sign-in.ts";
import { tempFolder } from "../temp-folder.ts";
import { toolsOf } from "./tools-of.ts";

/** Signs in to Grok Build, whose tool ends well, and does `then` before anything checks the account. */
async function signsIn(name: string, then: (bin: string, closed: AbortController) => void) {
  const folder = tempFolder(name);
  const [bin, runsDir] = [join(folder, "bin"), join(folder, "runs")];
  for (const made of [bin, runsDir]) mkdirSync(made);
  plantCli(bin, "grok");
  for (const cue of ["grok-signed-out", "let-in"]) writeFileSync(join(bin, cue), "");
  const closed = new AbortController();
  const told: unknown[] = [];
  const signIns = providerSignIns({
    searchRoots: searchRoots({ path: "", home: "", providerRoot: folder, platform: "darwin" }),
    tools: toolsOf({ PATH: process.env["PATH"] ?? "" }),
    runsDir,
    cliCatalog: cliCatalog(),
    runs: runCounts(),
    closed: closed.signal,
    open: () => Promise.resolve(true),
    tell: () => undefined,
    signInChanged: async (_provider, _account, to) => {
      told.push(to);
      if (to === "unchecked") then(bin, closed);
    },
  });
  const [ended] = await Promise.allSettled([signIns.run({ provider: "grok" })]);
  return { ended, told };
}

void test("a tool that is gone by the check frees nothing", async () => {
  const { ended, told } = await signsIn("sign-in-gone", (bin) => rmSync(join(bin, "grok")));
  assert.deepEqual([ended, told], [{ status: "fulfilled", value: "failed" }, ["unchecked"]]);
});

void test("a check that the quit stopped frees nothing", async () => {
  const { ended, told } = await signsIn("sign-in-quit", (_bin, closed) => closed.abort(CLOSED));
  assert.deepEqual([ended?.status, told], ["rejected", ["unchecked"]]);
});
