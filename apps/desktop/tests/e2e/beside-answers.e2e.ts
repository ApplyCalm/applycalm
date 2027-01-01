// What the person picked in a list that shows its answer beside the field, as react-select and Ant
// Design draw it, stays out of the agent's read, and the words around it stay, on a real Chromium tab
// (ARCHITECTURE §4.4). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsReadInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const PICKED = [
  "1977",
  "23rd",
  "Orchard Savings",
  "Mill Trust",
  "1968",
  "Harbour Union",
  "Q1983417",
  "60-14-22",
  "Savings account",
  "1959",
  "Cedar Trust",
  "1944",
  "Brumaire",
  "Juniper Trust",
  "Willow Trust",
  "Personal checking account",
  "1931",
  "Chosen: Frimaire",
  "[selected]",
];
const SHOWN = [
  "Year of birth *",
  "We ask this for your insurance.",
  "Toggle flyout",
  "Select...",
  "This field is required.",
  "Bank name",
  "Open",
  "Year of birth of the applicant",
  "Your bank",
  "Eight digits, no spaces",
  "Oak doors",
  "Bank sort code",
  "Bank account type",
  "Name of your bank",
  "Older than a century",
  "Younger than a century",
  "Use the arrows to choose.",
  "You must be at least 18 years old",
  "Needed",
  "Nineteen thirty-one",
  "Start in Frimaire",
  "This is the bank we pay your wages into",
  "Start typing...",
  "Institution",
  "Answer missing",
];

void test("the read hides an answer a list shows beside its field", LIMIT, async () => {
  const { tree } = await actsReadInHost(
    freshFolder("beside-answers"),
    forms.pageUrl("beside-answers"),
    [],
  );
  const leaks = PICKED.filter((picked) => tree.includes(picked));
  const lost = SHOWN.filter((shown) => !tree.includes(shown));
  assert.deepEqual({ leaks, lost }, { leaks: [], lost: [] }, tree);
  // Seven fields have this label, and it names six of them, as the page forgot to tie one.
  const banks = tree.split("\n").filter((line) => line.includes("Bank name"));
  assert.equal(banks.length, 7 + 6, tree);
});
