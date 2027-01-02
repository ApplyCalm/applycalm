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
import { computer, grok } from "./known-computer.ts";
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

void test("a sign-out that could not be kept leaves what was known, and Settings follow an answer", async () => {
  const on = computer("answers-follow");
  const heard: unknown[] = [];
  let fails = true;
  const { known, signInChanged, answered } = providerAnswers(on.place, {
    failed: (error) => assert.fail(String(error)),
    quitting: on.quitting.signal,
    signInChanged: async (...of) => {
      if (fails) throw new Error("The disk is full.");
      heard.push(of);
    },
  });
  const out = { ...grok, catalog: { state: "signedOut", models: [] } } as const;
  known.asking("grok")(out);
  await assert.rejects(signInChanged("grok", null, "signedOut"), /disk is full/);
  assert.deepEqual(known.now(), [out]);
  fails = false;
  // With nobody signed out in Settings there is nothing to follow.
  await answered("grok", null);
  assert.deepEqual(heard, []);
  on.change({ signedIn: { grok: "2026-12-30T15:00:00.000Z" }, signedOut: ["grok"] });
  await answered("grok", null);
  known.asking("grok")(grok);
  assert.deepEqual(heard, [
    ["grok", null, "answered"],
    ["grok", null, "answered"],
  ]);
  // One that began before someone signed out is of the account that was there.
  const late = known.asking("grok");
  await signInChanged("grok", null, "signedOut");
  late(grok);
  assert.deepEqual([heard.length, known.now()], [3, []]);
});
