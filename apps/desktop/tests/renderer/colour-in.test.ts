// The colour of each setup in the agent's picker, which tells it from the provider's others.
import assert from "node:assert/strict";
import { test } from "node:test";
import { colourIn } from "../../src/renderer/colour-in.ts";

const WORK = "claude-00000000-0000-4000-8000-000000000001";
const setups = [{ id: WORK, name: "Work", colour: "teal" }];

void test("an added setup shows its own colour, and the provider's own only beside it", () => {
  const ownColours = { claude: "red", pi: "blue" };
  const look = { accounts: [], setups, ownColours, ownColour: "green" as const };
  assert.equal(colourIn(look, WORK), "teal");
  assert.equal(colourIn(look, "claude"), "red");
  assert.equal(colourIn(look, "pi"), undefined, "Pi has no other setup to be told from");
  assert.equal(colourIn(look, "codex"), undefined);
  assert.equal(colourIn({ ...look, setups: undefined }, "claude"), undefined);
});

void test("a Codex account beside the person's own Codex gives both their colours", () => {
  const work = { id: "codex-1a2b3c4d", name: "Work", home: "/codex/work", colour: "amber" };
  const look = { accounts: [work], ownColour: "green" as const };
  assert.equal(colourIn(look, "codex"), "green");
  assert.equal(colourIn(look, work.id), "amber");
});
