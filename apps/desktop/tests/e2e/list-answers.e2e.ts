// What the person picked in a list a page draws stays out of the agent's read, also where the answer
// is only a name inside the list or the list's own name, on a real Chromium tab (ARCHITECTURE §4.4).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsReadInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const PICKED = [
  ..."1990 May June 1985 1961 1948 1937 1929".split(" "),
  "Orchard Savings",
  "Harbour Union",
  "April 1953",
  "March 1939",
  "03/39",
  "Savings account",
  "04/53",
];
// What says that nothing is chosen, what a field asks, what a button does and ordinary answers.
const SHOWN = [
  "Select...",
  "YYYY",
  "Search your bank",
  "Bank branch",
  "Open branches",
  "Your date of birth",
  "Branch street",
  "Python",
  "Java",
  "Oak doors",
  "Dusk",
];

void test("the read hides what the person picked in a drawn list", LIMIT, async () => {
  const { tree } = await actsReadInHost(
    freshFolder("list-answers"),
    forms.pageUrl("list-answers"),
    [],
  );
  const leaks = PICKED.filter((picked) => tree.includes(picked));
  const lost = SHOWN.filter((shown) => !tree.includes(`"${shown}"`));
  assert.deepEqual({ leaks, lost }, { leaks: [], lost: [] }, tree);
});
