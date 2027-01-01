// The lists of models the app keeps, as someone signs a provider in or out. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { providerAnswers } from "../../src/main/provider-answers.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { tempFolder } from "../temp-folder.ts";
import { toolsOf } from "./tools-of.ts";

const SIDE = "grok-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";

void test("a list read before a sign-out counts for no setup on that home", async () => {
  const folder = tempFolder("provider-answers");
  const bin = join(folder, "bin");
  const runsDir = join(folder, "runs");
  for (const made of [bin, runsDir]) mkdirSync(made);
  plantCli(bin, "grok");
  const settings = (): Settings => ({
    language: "en",
    appearance: "system",
    setups: [{ id: SIDE, name: "Side" }],
  });
  const tools = toolsOf({ PATH: process.env["PATH"] ?? "" }, settings);
  const roots = searchRoots({ path: "", home: "", providerRoot: folder, platform: "darwin" });
  const place = { data: folder, searchRoots: roots, tools, settings };
  const { signal } = new AbortController();
  /** How many answers were known as each change of the sign-in was kept. */
  const keptWith: number[] = [];
  const { known, cliCatalog, signInChanged } = providerAnswers(place, {
    failed: (error) => assert.fail(String(error)),
    quitting: signal,
    signInChanged: async () => void keptWith.push(known.now().length),
  });
  const read = () =>
    cliCatalog.read({ searchRoots: roots, tools, runsDir }, signal, {
      provider: "grok",
      account: SIDE,
    });
  const before = read();
  await signInChanged("grok", null);
  await before;
  assert.deepEqual(known.now(), []);
  assert.equal(cliCatalog.listed("grok/grok-one", SIDE), false);
  await read();
  const asked = readFileSync(join(bin, "calls"), "utf8").split("\n");
  assert.equal(asked.filter((line) => line.includes('"models"')).length, 2);
  assert.equal(cliCatalog.listed("grok/grok-one", SIDE), true);
  // The answer that confirmed the sign-in stays, so nothing asks the tool again for it.
  const kept = known.now();
  assert.equal(kept.length, 1);
  await signInChanged("grok", SIDE, "confirmed");
  assert.deepEqual(known.now(), kept);
  assert.equal(cliCatalog.listed("grok/grok-one", SIDE), true);
  // That nobody is signed in is kept before the answers go, so at no time does nothing say it.
  await signInChanged("grok", SIDE, "signedOut");
  assert.deepEqual([known.now(), keptWith], [[], [0, 1, 1]]);
});
