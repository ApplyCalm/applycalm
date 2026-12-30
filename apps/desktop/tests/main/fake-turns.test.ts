// The made-up turns of a test, each of the application it names (ENGINEERING §2.2). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { type FakeTurn, importHarness } from "../../src/main/import-harness.ts";

const SEARCH = {
  cwd: "/stand-in/run",
  prompt: "APPLYCALM_PROMPT",
  compactPrompt: "APPLYCALM_COMPACT_PROMPT",
  task: "APPLYCALM_TASK",
  found: () => Promise.resolve(),
};

/** A search turn that says `says`, of `application` if it names one. */
const search = (says: string, application?: number) => ({
  calls: [],
  finds: [],
  says,
  ...(application === undefined ? {} : { application }),
});

void test("a made-up turn that names an application is that one's, whichever starts first", async () => {
  const turns: [FakeTurn, ...FakeTurn[]] = [
    search("any, first"),
    search("2, first", 2),
    search("1, first", 1),
    search("2, then", 2),
    search("any, then"),
  ];
  const harnessOf = importHarness(turns, {});
  const saidIn = async (application?: number) => {
    const heard: string[] = [];
    const of = application === undefined ? {} : { application };
    const said = async (words: string) => void heard.push(words);
    const run = harnessOf(undefined, false, undefined, of).runSearch({ ...SEARCH, said });
    await Effect.runPromise(run);
    return heard.join();
  };
  const heard: string[] = [];
  // A CV import has no application, and the third has no turn of its own.
  for (const application of [undefined, 1, 2, 3, 2, 2, 1]) heard.push(await saidIn(application));
  assert.deepEqual(heard, [
    "any, first",
    "1, first",
    "2, first",
    "any, then",
    "2, then",
    "2, then",
    "1, first",
  ]);
});
