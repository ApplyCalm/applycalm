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

void test("the read hides what the person picked in a drawn list", LIMIT, async () => {
  const { tree } = await actsReadInHost(
    freshFolder("list-answers"),
    forms.pageUrl("list-answers"),
    [],
  );
  for (const picked of ["1990", "May", "June", "Orchard Savings", "1985"])
    assert.ok(!tree.includes(picked), `${picked} in ${tree}`);
  // What says that nothing is chosen, what a field asks and an ordinary answer stay.
  for (const shown of ["Select...", "Search your bank", "Oak doors", "Dusk"])
    assert.ok(tree.includes(`"${shown}"`), `${shown} in ${tree}`);
});
